import { readFile } from "node:fs/promises";
import path from "node:path";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { storage } from "@/lib/storage";
import { paperLogoKey } from "@/server/branding";

/**
 * Identidade visual aprovada da Nexo Academy, aplicada a uma empresa já cadastrada.
 * O logotipo é branco (site e menus têm fundo preto); a versão laranja vai junto para papel branco.
 */
export const NEXO_IDENTITY = {
  primaryColor: "#FF8A00", secondaryColor: "#0B0B0C", accentColor: "#FFC21A",
  salesHighlight: "#FF8A00", salesBackground: "#0B0B0C", defaultTheme: "LIGHT",
} as const;

const FIELDS = [...(Object.keys(NEXO_IDENTITY) as (keyof typeof NEXO_IDENTITY)[]), "logoKey"] as const;
const backupKey = (companyId: string) => `companies/${companyId}/identidade-anterior.json`;

/** Compara a situação atual com a identidade nova; com `apply`, grava e guarda os valores anteriores (o logotipo antigo não é apagado). */
export async function applyIdentity(companyId: string, apply: boolean) {
  const b = await db.branding.findUniqueOrThrow({ where: { companyId } });
  const logoKey = `companies/${companyId}/logo-${b.logoVersion + 1}.png`;
  const before = Object.fromEntries(FIELDS.map((f) => [f, b[f]])) as Record<(typeof FIELDS)[number], string | null>;
  const logos = await Promise.all(["nexo-logo-branca.png", "nexo-logo-laranja.png"].map((f) => readFile(path.join(process.cwd(), "public/brand", f))));
  const current = b.logoKey ? await storage.get(b.logoKey) : null;
  const newLogo = !current?.equals(logos[0]);
  const art = (await db.certificateSettings.findUnique({ where: { companyId }, select: { nexoArt: true } }))?.nexoArt ?? false;
  const changes: { field: string; from: string | null; to: string }[] = FIELDS.filter((f) => (f === "logoKey" ? newLogo : before[f] !== NEXO_IDENTITY[f]))
    .map((field) => ({ field, from: before[field], to: field === "logoKey" ? logoKey : NEXO_IDENTITY[field] }));
  if (!art) changes.push({ field: "certificado", from: "sem fotos", to: "fotos por área e selo da Nexo Academy" });
  if (!apply || !changes.length) return changes;

  // Só a primeira aplicação guarda o "antes": rodar de novo não pode trocar a cópia pelos valores já novos.
  if (!(await storage.get(backupKey(companyId)))) await storage.put(backupKey(companyId), Buffer.from(JSON.stringify(before, null, 2)));
  if (newLogo) {
    await storage.put(logoKey, logos[0]);
    await storage.put(paperLogoKey(logoKey), logos[1]);
  }
  await db.$transaction(async (tx) => {
    await tx.branding.update({ where: { companyId }, data: { ...NEXO_IDENTITY, ...(newLogo ? { logoKey, logoVersion: b.logoVersion + 1 } : {}) } });
    await tx.certificateSettings.upsert({ where: { companyId }, create: { companyId, nexoArt: true }, update: { nexoArt: true } });
    await audit({ action: "branding.updated", companyId, entityType: "branding", entityId: companyId, metadata: { origem: "identidade:aplicar", antes: before } }, tx);
  });
  return changes;
}

/** Volta às cores e ao logotipo guardados pela primeira aplicação. Devolve false quando não há o que desfazer. */
export async function undoIdentity(companyId: string) {
  const raw = await storage.get(backupKey(companyId));
  if (!raw) return false;
  const before = JSON.parse(raw.toString());
  await db.$transaction(async (tx) => {
    await tx.branding.update({ where: { companyId }, data: { ...before, logoVersion: { increment: 1 } } });
    await tx.certificateSettings.updateMany({ where: { companyId }, data: { nexoArt: false } });
    await audit({ action: "branding.updated", companyId, entityType: "branding", entityId: companyId, metadata: { origem: "identidade:aplicar --desfazer", depois: before } }, tx);
  });
  await storage.remove(backupKey(companyId));
  return true;
}
