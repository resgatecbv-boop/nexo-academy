import type { TokenType } from "@prisma/client";
import { db } from "@/lib/db";
import { randomToken, sha256 } from "@/lib/crypto";

const TTL_MS: Record<TokenType, number> = {
  EMAIL_VERIFY: 48 * 3600_000,
  PASSWORD_RESET: 3600_000,
  INVITE: 7 * 24 * 3600_000,
};

/** Cria um token de uso único. Só o hash é guardado no banco. */
export async function issueToken(userId: string, type: TokenType): Promise<string> {
  const token = randomToken();
  await db.$transaction([
    db.verificationToken.updateMany({ where: { userId, type, usedAt: null }, data: { usedAt: new Date() } }),
    db.verificationToken.create({
      data: { userId, type, tokenHash: sha256(token), expiresAt: new Date(Date.now() + TTL_MS[type]) },
    }),
  ]);
  return token;
}

/** Consome o token de forma atômica: só uma requisição consegue usá-lo. */
export async function consumeToken(token: string, types: TokenType[]): Promise<{ userId: string; type: TokenType } | null> {
  if (!token || token.length > 200) return null;
  const tokenHash = sha256(token);
  const row = await db.verificationToken.findUnique({ where: { tokenHash } });
  if (!row || !types.includes(row.type) || row.usedAt || row.expiresAt < new Date()) return null;
  const updated = await db.verificationToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
  if (updated.count !== 1) return null;
  return { userId: row.userId, type: row.type };
}

export async function peekToken(token: string, types: TokenType[]) {
  if (!token || token.length > 200) return null;
  const row = await db.verificationToken.findUnique({ where: { tokenHash: sha256(token) }, include: { user: { select: { email: true, name: true } } } });
  if (!row || !types.includes(row.type) || row.usedAt || row.expiresAt < new Date()) return null;
  return row;
}
