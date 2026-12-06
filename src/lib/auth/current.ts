import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { loadSession, SESSION_COOKIE, SESSION_TTL_MS } from "@/lib/auth/session";
import { buildContext, can, type AuthContext } from "@/lib/rbac/context";
import type { Permission } from "@/lib/rbac/permissions";

export async function requestMeta() {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null;
  return { ip, userAgent: h.get("user-agent") };
}

export async function setSessionCookie(token: string) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_MS / 1000,
  });
}

export async function clearSessionCookie() {
  (await cookies()).delete(SESSION_COOKIE);
}

/** Sessão + contexto de autorização da requisição atual (ou null). */
export const getAuth = cache(async (): Promise<AuthContext | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const session = await loadSession(token);
  if (!session) return null;
  return buildContext(session, await requestMeta());
});

/** Exige usuário autenticado (e MFA concluído, quando ativado). */
export async function requireAuth(): Promise<AuthContext> {
  const ctx = await getAuth();
  if (!ctx) redirect("/entrar");
  if (ctx.mfaEnabled && !ctx.mfaVerified) redirect("/verificar-mfa");
  return ctx;
}

/** Para páginas: exige permissão ou mostra 403. */
export async function requirePermission(perm: Permission): Promise<AuthContext> {
  const ctx = await requireAuth();
  if (!can(ctx, perm)) redirect("/sem-permissao");
  return ctx;
}
