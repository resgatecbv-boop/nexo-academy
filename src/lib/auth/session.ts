import { db } from "@/lib/db";
import { randomToken, sha256 } from "@/lib/crypto";

export const SESSION_COOKIE = "nexo_session";
export const SESSION_TTL_MS = 30 * 24 * 3600_000;

export type RequestMeta = { ip?: string | null; userAgent?: string | null };

export async function createSession(
  userId: string,
  opts: RequestMeta & { activeCompanyId?: string | null; mfaVerified: boolean },
) {
  const token = randomToken();
  const session = await db.session.create({
    data: {
      userId,
      tokenHash: sha256(token),
      activeCompanyId: opts.activeCompanyId ?? null,
      mfaVerified: opts.mfaVerified,
      ip: opts.ip ?? null,
      userAgent: opts.userAgent?.slice(0, 300) ?? null,
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    },
  });
  return { token, session };
}

/** Carrega sessão válida (não expirada, não revogada, usuário ativo). */
export async function loadSession(token: string | undefined | null) {
  if (!token || token.length > 200) return null;
  const session = await db.session.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: { include: { platformRole: true } } },
  });
  if (!session || session.revokedAt || session.expiresAt < new Date()) return null;
  if (session.user.status !== "ACTIVE") return null;
  if (Date.now() - session.lastSeenAt.getTime() > 5 * 60_000) {
    await db.session.update({ where: { id: session.id }, data: { lastSeenAt: new Date() } });
  }
  return session;
}

export async function revokeSession(id: string) {
  await db.session.updateMany({ where: { id, revokedAt: null }, data: { revokedAt: new Date() } });
}

export async function revokeAllUserSessions(userId: string, exceptSessionId?: string) {
  await db.session.updateMany({
    where: { userId, revokedAt: null, ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}) },
    data: { revokedAt: new Date() },
  });
}
