import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { conflict, forbidden, invalid, notFound } from "@/lib/errors";
import { assertCan, can, effectivePermissions, isOwner, type AuthContext } from "@/lib/rbac/context";
import { isPermission, PLATFORM_ONLY_PERMISSIONS, type Permission } from "@/lib/rbac/permissions";

/** Cargos que podem ser atribuídos dentro de uma empresa: os de sistema + os personalizados dela. */
export function assignableRolesWhere(companyId: string) {
  return { scope: "COMPANY" as const, OR: [{ companyId: null }, { companyId }] };
}

export async function listRoles(ctx: AuthContext) {
  assertCan(ctx, "roles.read");
  const companyId = ctx.companyId!;
  const roles = await db.role.findMany({
    where: { OR: [{ companyId: null }, { companyId }] },
    orderBy: [{ isSystem: "desc" }, { name: "asc" }],
    include: { _count: { select: { memberships: { where: { companyId } }, platformUsers: true } } },
  });
  return roles;
}

export async function getRole(ctx: AuthContext, id: string) {
  assertCan(ctx, "roles.read");
  const role = await db.role.findUnique({ where: { id } });
  if (!role || (role.companyId && role.companyId !== ctx.companyId)) throw notFound();
  return role;
}

/** Ninguém concede permissões que não possui (exceto o Proprietário). */
export function assertCanGrant(ctx: AuthContext, permissions: string[]) {
  if (isOwner(ctx)) return;
  const mine = effectivePermissions(ctx);
  const extra = permissions.filter((p) => !mine.has(p));
  if (extra.length) throw forbidden("Você não pode conceder permissões que não possui.");
}

const roleInput = z.object({
  name: z.string().trim().min(2, "Informe o nome do cargo.").max(60),
  description: z.string().trim().max(240).optional().transform((v) => v || null),
  permissions: z.array(z.string()).max(100),
});

function cleanPermissions(list: string[], allowPlatform: boolean): Permission[] {
  const uniq = [...new Set(list)];
  for (const p of uniq) if (!isPermission(p)) throw invalid(`Permissão desconhecida: ${p}`);
  const perms = uniq as Permission[];
  if (!allowPlatform && perms.some((p) => PLATFORM_ONLY_PERMISSIONS.includes(p))) {
    throw invalid("Permissões de plataforma não podem ser usadas em cargos de empresa.");
  }
  return perms;
}

function slugKey(name: string) {
  return (
    "custom_" +
    name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40)
  );
}

export async function createRole(ctx: AuthContext, input: unknown) {
  assertCan(ctx, "roles.manage");
  const data = roleInput.parse(input);
  const permissions = cleanPermissions(data.permissions, false);
  assertCanGrant(ctx, permissions);
  const companyId = ctx.companyId!;
  let key = slugKey(data.name);
  if (await db.role.findFirst({ where: { companyId, key } })) key = `${key}_${Date.now().toString(36)}`;
  return db.$transaction(async (tx) => {
    const role = await tx.role.create({
      data: { companyId, key, name: data.name, description: data.description, scope: "COMPANY", permissions },
    });
    await audit({ action: "role.created", companyId, actorUserId: ctx.userId, entityType: "role", entityId: role.id, metadata: { name: role.name, permissions }, ip: ctx.ip, userAgent: ctx.userAgent }, tx);
    return role;
  });
}

export async function updateRole(ctx: AuthContext, id: string, input: unknown) {
  const role = await getRole(ctx, id);
  if (role.isSystem) {
    // Cargos de sistema valem para todas as empresas: só a plataforma edita.
    if (!can(ctx, "platform.roles.manage")) throw forbidden("Cargos de sistema só podem ser alterados pela administração da plataforma.");
    if (role.key === "owner") throw forbidden("O cargo de Proprietário não pode ser alterado.");
  } else {
    assertCan(ctx, "roles.manage");
  }
  const data = roleInput.parse(input);
  const requested = cleanPermissions(data.permissions, role.scope === "PLATFORM");
  // Permissões que o ator não possui não podem ser adicionadas nem removidas por ele: são preservadas.
  const mine = effectivePermissions(ctx);
  const preserved = isOwner(ctx) ? [] : role.permissions.filter((p) => !mine.has(p));
  const added = requested.filter((p) => !preserved.includes(p));
  assertCanGrant(ctx, added);
  const permissions = [...new Set([...added, ...preserved])];
  if (ctx.membership?.roleId === role.id && !ctx.platform) {
    throw forbidden("Você não pode alterar o cargo que você mesmo ocupa.");
  }
  return db.$transaction(async (tx) => {
    const updated = await tx.role.update({
      where: { id },
      data: { name: data.name, description: data.description, permissions },
    });
    await audit({
      action: "role.updated", companyId: role.companyId ?? ctx.companyId, actorUserId: ctx.userId, entityType: "role", entityId: id,
      metadata: { before: role.permissions, after: permissions }, ip: ctx.ip, userAgent: ctx.userAgent,
    }, tx);
    return updated;
  });
}

export async function deleteRole(ctx: AuthContext, id: string) {
  assertCan(ctx, "roles.manage");
  const role = await getRole(ctx, id);
  if (role.isSystem) throw forbidden("Cargos de sistema não podem ser excluídos.");
  const inUse = await db.membership.count({ where: { roleId: id } });
  if (inUse) throw conflict(`Este cargo está atribuído a ${inUse} usuário(s). Altere o cargo deles antes de excluir.`);
  await db.$transaction(async (tx) => {
    await tx.role.delete({ where: { id } });
    await audit({ action: "role.deleted", companyId: role.companyId, actorUserId: ctx.userId, entityType: "role", entityId: id, metadata: { name: role.name }, ip: ctx.ip, userAgent: ctx.userAgent }, tx);
  });
}

/** Cargos que o ator pode atribuir na empresa ativa (sem escalar privilégios). */
export async function listAssignableRoles(ctx: AuthContext) {
  const roles = await db.role.findMany({ where: assignableRolesWhere(ctx.companyId!), orderBy: [{ isSystem: "desc" }, { name: "asc" }] });
  if (isOwner(ctx)) return roles;
  const mine = effectivePermissions(ctx);
  return roles.filter((r) => r.permissions.every((p) => mine.has(p)));
}
