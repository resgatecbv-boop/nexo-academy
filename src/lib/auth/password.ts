import bcrypt from "bcryptjs";
import { z } from "zod";

const COST = 12;

export const passwordSchema = z
  .string()
  .min(10, "A senha deve ter pelo menos 10 caracteres.")
  .max(128, "A senha deve ter no máximo 128 caracteres.")
  .refine((v) => /[a-zA-Z]/.test(v) && /\d/.test(v), "Use letras e números na senha.");

export function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, COST);
}

let dummyHash: Promise<string> | undefined;

export async function verifyPassword(plain: string, hash: string | null | undefined): Promise<boolean> {
  // Quando o usuário não existe, compara contra um hash descartável para não
  // revelar pelo tempo de resposta se o e-mail está cadastrado.
  if (!hash) {
    dummyHash ??= bcrypt.hash("nexo-dummy-password", COST);
    await bcrypt.compare(plain, await dummyHash);
    return false;
  }
  return bcrypt.compare(plain, hash);
}
