import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { forbidden, invalid } from "@/lib/errors";
import { assertCan, type AuthContext } from "@/lib/rbac/context";
import { sniffImage, storage } from "@/lib/storage";
import { hexColor } from "@/server/validation";
import { parseLocalDateTime } from "@/lib/tz";

export const PLATFORM_BRAND = {
  name: "Nexo Academy",
  logo: "/brand/nexo-logo-branca.webp",
  icon: "/brand/nexo-icon-192.png",
  primaryColor: "#FF8A00",
  secondaryColor: "#0B0B0C",
  accentColor: "#FFC21A",
};

export async function getBranding(companyId: string) {
  return db.branding.upsert({
    where: { companyId },
    update: {},
    create: { companyId, displayName: (await db.company.findUniqueOrThrow({ where: { id: companyId } })).name },
  });
}

export function logoUrl(b: { companyId: string; logoKey: string | null; logoVersion: number }) {
  return b.logoKey ? `/api/marca/${b.companyId}/logo?v=${b.logoVersion}` : null;
}

/**
 * Versão do logotipo para papel branco, guardada ao lado do logotipo principal (…/logo-3.png → …/logo-3-papel.png).
 * É opcional: serve para marcas cujo logotipo é branco e sumiria no certificado.
 */
export const paperLogoKey = (logoKey: string) => logoKey.replace(/(\.\w+)$/, "-papel$1");

const brandingSchema = z.object({
  displayName: z.string().trim().min(2).max(80),
  tagline: z.string().trim().max(160).optional().transform((v) => v || null),
  primaryColor: hexColor,
  secondaryColor: hexColor,
  accentColor: hexColor,
  defaultTheme: z.enum(["LIGHT", "DARK", "SYSTEM"]),
  hidePlatformBrand: z.string().optional().transform((v) => v === "on"),
});

export async function updateBranding(ctx: AuthContext, input: unknown) {
  assertCan(ctx, "company.branding");
  const companyId = ctx.companyId!;
  const data = brandingSchema.parse(input);
  await getBranding(companyId);
  if (data.hidePlatformBrand) {
    const sub = await db.companySubscription.findUnique({ where: { companyId }, include: { plan: true } });
    if (sub && (sub.status === "CANCELLED" || !sub.plan.whiteLabel)) throw forbidden(`O plano ${sub.plan.name} não inclui white-label (ocultar a marca da plataforma).`);
  }
  await db.$transaction(async (tx) => {
    await tx.branding.update({ where: { companyId }, data });
    await audit({ action: "branding.updated", companyId, actorUserId: ctx.userId, entityType: "branding", entityId: companyId, metadata: data, ip: ctx.ip, userAgent: ctx.userAgent }, tx);
  });
}

async function removeLogoFiles(key: string) {
  await storage.remove(key);
  await storage.remove(paperLogoKey(key));
}

export const MAX_LOGO_BYTES = 1024 * 1024;

/** Upload do logotipo: PNG, JPEG ou WebP até 1 MB, tipo verificado pelo conteúdo. SVG é recusado (pode conter scripts). */
export async function uploadLogo(ctx: AuthContext, file: File | null) {
  assertCan(ctx, "company.branding");
  const companyId = ctx.companyId!;
  if (!file || file.size === 0) throw invalid("Escolha um arquivo de imagem.");
  if (file.size > MAX_LOGO_BYTES) throw invalid("O logotipo deve ter no máximo 1 MB.");
  const buf = Buffer.from(await file.arrayBuffer());
  const kind = sniffImage(buf);
  if (!kind) throw invalid("Formato não aceito. Envie PNG, JPEG ou WebP.");
  const b = await getBranding(companyId);
  const key = `companies/${companyId}/logo-${b.logoVersion + 1}.${kind.ext}`;
  await storage.put(key, buf);
  await db.$transaction(async (tx) => {
    await tx.branding.update({ where: { companyId }, data: { logoKey: key, logoVersion: b.logoVersion + 1 } });
    await audit({ action: "branding.updated", companyId, actorUserId: ctx.userId, entityType: "branding", entityId: companyId, metadata: { logo: key, bytes: buf.length }, ip: ctx.ip, userAgent: ctx.userAgent }, tx);
  });
  if (b.logoKey) await removeLogoFiles(b.logoKey);
}

export async function removeLogo(ctx: AuthContext) {
  assertCan(ctx, "company.branding");
  const b = await getBranding(ctx.companyId!);
  if (!b.logoKey) return;
  await db.branding.update({ where: { companyId: b.companyId }, data: { logoKey: null, logoVersion: b.logoVersion + 1 } });
  await removeLogoFiles(b.logoKey);
  await audit({ action: "branding.updated", companyId: b.companyId, actorUserId: ctx.userId, entityType: "branding", entityId: b.companyId, metadata: { logo: null }, ip: ctx.ip, userAgent: ctx.userAgent });
}

// ───────────── páginas de venda

const salesSchema = z.object({
  salesHighlight: hexColor,
  salesBackground: hexColor,
  salesWhatsapp: z.string().trim().optional().transform((v) => (v ? v.replace(/\D/g, "") : null))
    .refine((v) => v === null || /^\d{10,15}$/.test(v), "Informe o WhatsApp com DDI e DDD, ex.: 55 11 99999-0000."),
  salesWhatsappText: z.string().trim().max(300).optional().transform((v) => v || null),
  offerEndsAt: z.string().trim().optional(),
  offerLabel: z.string().trim().max(40).optional().transform((v) => v || "Finaliza em"),
});

/** Visual das páginas de venda, contador regressivo geral e botão "Tirar dúvidas" (WhatsApp). */
export async function updateSalesSettings(ctx: AuthContext, input: unknown) {
  assertCan(ctx, "company.branding");
  const companyId = ctx.companyId!;
  const d = salesSchema.parse(input);
  const tz = (await db.company.findUniqueOrThrow({ where: { id: companyId }, select: { timezone: true } })).timezone;
  const offerEndsAt = d.offerEndsAt ? parseLocalDateTime(d.offerEndsAt, tz) : null;
  if (offerEndsAt && isNaN(offerEndsAt.getTime())) throw invalid("Data do contador inválida.");
  const data = { ...d, offerEndsAt };
  await getBranding(companyId);
  await db.$transaction(async (tx) => {
    await tx.branding.update({ where: { companyId }, data });
    await audit({ action: "branding.sales_updated", companyId, actorUserId: ctx.userId, entityType: "branding", entityId: companyId, metadata: { ...data, offerEndsAt: offerEndsAt?.toISOString() ?? null }, ip: ctx.ip, userAgent: ctx.userAgent }, tx);
  });
}

export type SalesConfig = { highlight: string; background: string; whatsapp: string | null; whatsappText: string | null; offerEndsAt: Date | null; offerLabel: string };

export async function salesConfig(companyId: string | null | undefined): Promise<SalesConfig> {
  const b = companyId ? await db.branding.findUnique({ where: { companyId } }) : null;
  return {
    highlight: b?.salesHighlight ?? "#FF8A00", background: b?.salesBackground ?? "#0B0B0C",
    whatsapp: b?.salesWhatsapp ?? null, whatsappText: b?.salesWhatsappText ?? null,
    offerEndsAt: b?.offerEndsAt ?? null, offerLabel: b?.offerLabel ?? "Finaliza em",
  };
}
