import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";

/**
 * Limite de requisições por janela deslizante, persistido no PostgreSQL
 * (funciona com várias instâncias). Para alto volume, trocar por Redis.
 */
export async function rateLimit(key: string, max: number, windowMs: number): Promise<void> {
  const since = new Date(Date.now() - windowMs);
  await db.$transaction(async (tx) => {
    // Serializa requisições concorrentes da mesma chave em todas as instâncias.
    await tx.$queryRaw`SELECT 1::int AS locked FROM pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
    const count = await tx.rateLimitHit.count({ where: { key, createdAt: { gte: since } } });
    if (count >= max) throw new AppError("RATE_LIMITED", "Muitas tentativas. Aguarde alguns minutos e tente novamente.");
    await tx.rateLimitHit.create({ data: { key } });
  });
  if (Math.random() < 0.01) {
    await db.rateLimitHit.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 24 * 3600_000) } } });
  }
}

export async function clearRateLimit(key: string) {
  await db.rateLimitHit.deleteMany({ where: { key } });
}
