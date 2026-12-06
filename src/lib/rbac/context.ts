import { db } from "@/lib/db";
import { forbidden } from "@/lib/errors";
import type { Permission } from "@/lib/rbac/permissions";
import type { loadSession } from "@/lib/auth/session";

type LoadedSession = NonNullable<Awaited<ReturnType<typeof loadSession>>>;

export type AuthContext = {
  userId: string;
  sessionId: string;
  email: string;
  name: string;
  mfaEnabled: boolean;
  mfaVerified: boolean;
  /** Cargo de plataforma (Proprietário/Superadmin): vale para todas as empresas. */
  platform: { roleKey: string; roleName: string; permissions: Set<string> } | null;
  /** Empresa ativa nesta sessão. */
  companyId: string | null;
  membership: { id: string; roleId: string; roleKey: string; roleName: string; permissions: Set<string> } | null;
  ip?: string | null;
  userAgent?: string | null;
};

export async function buildContext(session: LoadedSession, meta?: { ip?: string | null; userAgent?: string | null }): Promise<AuthContext> {
  const u = session.user;
  const platform =
    u.platformRole && u.platformRole.scope === "PLATFORM"
      ? { roleKey: u.platformRole.key, roleName: u.platformRole.name, permissions: new Set(u.platformRole.permissions) }
      : null;

  const memberships = await db.membership.findMany({
    where: { userId: u.id, status: "ACTIVE", company: { status: "ACTIVE" } },
    include: { role: true },
    orderBy: { createdAt: "asc" },
  });

  let companyId = session.activeCompanyId;
  let m = memberships.find((x) => x.companyId === companyId) ?? null;
  if (!m) {
    if (platform && companyId) {
      // Usuário de plataforma pode atuar em empresa sem vínculo direto.
      const exists = await db.company.findUnique({ where: { id: companyId }, select: { id: true } });
      if (!exists) companyId = null;
    } else {
      m = memberships[0] ?? null;
      companyId = m?.companyId ?? null;
    }
  }
  if (!companyId && platform) {
    const first = await db.company.findFirst({ orderBy: { createdAt: "asc" }, select: { id: true } });
    companyId = first?.id ?? null;
  }

  return {
    userId: u.id,
    sessionId: session.id,
    email: u.email,
    name: u.name,
    mfaEnabled: u.mfaEnabled,
    mfaVerified: session.mfaVerified,
    platform,
    companyId,
    membership: m
      ? { id: m.id, roleId: m.roleId, roleKey: m.role.key, roleName: m.role.name, permissions: new Set(m.role.permissions) }
      : null,
    ip: meta?.ip,
    userAgent: meta?.userAgent,
  };
}

export const isPlatformAdmin = (ctx: AuthContext) => !!ctx.platform?.permissions.has("platform.companies.manage");
export const isOwner = (ctx: AuthContext) => !!ctx.platform?.permissions.has("platform.owner");

/**
 * Verifica se o usuário pode executar `perm` na empresa `companyId`
 * (padrão: a empresa ativa). Permissões de plataforma valem em qualquer empresa;
 * as demais só valem na empresa do próprio vínculo.
 */
export function can(ctx: AuthContext, perm: Permission, companyId: string | null = ctx.companyId): boolean {
  if (ctx.mfaEnabled && !ctx.mfaVerified) return false;
  if (ctx.platform?.permissions.has(perm)) return true;
  if (!companyId || companyId !== ctx.companyId || !ctx.membership) return false;
  return ctx.membership.permissions.has(perm);
}

export function assertCan(ctx: AuthContext, perm: Permission, companyId?: string | null) {
  if (!can(ctx, perm, companyId === undefined ? ctx.companyId : companyId)) throw forbidden();
}

/** Conjunto efetivo de permissões na empresa ativa (para montar menus). */
export function effectivePermissions(ctx: AuthContext): Set<string> {
  if (ctx.mfaEnabled && !ctx.mfaVerified) return new Set();
  return new Set([...(ctx.platform?.permissions ?? []), ...(ctx.membership?.permissions ?? [])]);
}
