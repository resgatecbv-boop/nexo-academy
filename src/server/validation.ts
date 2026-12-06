import { z } from "zod";
import { BR_STATES, isValidCnpj, isValidCpf, onlyDigits } from "@/lib/format";

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email("Informe um e-mail válido.").max(254));
export const nameSchema = z.string().trim().min(2, "Informe o nome completo.").max(120);

const optionalText = (max = 120) =>
  z.string().trim().max(max).optional().transform((v) => (v ? v : null));

export const phoneSchema = z
  .string().trim().optional()
  .transform((v) => (v ? onlyDigits(v) : null))
  .refine((v) => v === null || (v.length >= 10 && v.length <= 13), "Telefone inválido.");

export const cpfSchema = z
  .string().trim().optional()
  .transform((v) => (v ? onlyDigits(v) : null))
  .refine((v) => v === null || isValidCpf(v), "CPF inválido.");

export const cnpjSchema = z
  .string().trim().optional()
  .transform((v) => (v ? onlyDigits(v) : null))
  .refine((v) => v === null || isValidCnpj(v), "CNPJ inválido.");

export const stateSchema = z
  .string().trim().toUpperCase().optional()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || BR_STATES.includes(v), "UF inválida.");

export const birthDateSchema = z
  .string().trim().optional()
  .transform((v) => (v ? new Date(`${v}T00:00:00Z`) : null))
  .refine((d) => d === null || (!isNaN(d.getTime()) && d < new Date() && d.getUTCFullYear() > 1900), "Data de nascimento inválida.");

/** Campos de perfil editáveis (todos opcionais, exceto nome). */
export const profileSchema = z.object({
  name: nameSchema,
  cpf: cpfSchema,
  birthDate: birthDateSchema,
  phone: phoneSchema,
  whatsapp: phoneSchema,
  city: optionalText(80),
  state: stateSchema,
  education: optionalText(80),
  profession: optionalText(80),
  jobTitle: optionalText(80),
});

export const hexColor = z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, "Use uma cor no formato #RRGGBB.");

export const slugSchema = z
  .string().trim().toLowerCase()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use apenas letras minúsculas, números e hífens.")
  .min(3).max(60);

export function formToObject(fd: FormData): Record<string, string> {
  const o: Record<string, string> = {};
  for (const [k, v] of fd.entries()) if (typeof v === "string" && !k.startsWith("$")) o[k] = v;
  return o;
}
