import "server-only";
import { getAuth } from "@/lib/auth/current";
import { AppError } from "@/lib/errors";

/** Contexto autenticado para rotas de API (MFA concluído). */
export async function apiAuth() {
  const ctx = await getAuth();
  if (!ctx || (ctx.mfaEnabled && !ctx.mfaVerified)) throw new AppError("UNAUTHENTICATED", "Sessão expirada. Entre novamente.");
  return ctx;
}
