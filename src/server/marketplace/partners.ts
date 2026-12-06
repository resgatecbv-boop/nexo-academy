import { z } from "zod";
import { randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { encrypt } from "@/lib/crypto";
import { forbidden, invalid, notFound } from "@/lib/errors";
import { isValidCnpj, isValidCpf, onlyDigits } from "@/lib/format";
import { assertCan, can, type AuthContext } from "@/lib/rbac/context";
import { getPayoutProvider } from "@/lib/payouts";
import { appUrl, sendMail } from "@/lib/mail";

export const PARTNER_STATUS = { PENDING: "Em análise", APPROVED: "Aprovado", SUSPENDED: "Suspenso", REJECTED: "Recusado" } as const;
export const PAYOUT_ACCOUNT = { NOT_CONNECTED: "Não conectada", PENDING: "Em validação no provedor", ACTIVE: "Ativa" } as const;

const pctToBp = (v: string) => Math.round(Number(v.replace(",", ".")) * 100);
const pctField = (label: string) => z.string().trim().min(1, `Informe ${label}.`).transform(pctToBp).refine((v) => Number.isFinite(v) && v >= 0 && v <= 10000, `${label[0].toUpperCase()}${label.slice(1)} deve ficar entre 0% e 100%.`);

// ───────────── configurações

export async function getSettings(companyId: string) {
  return (await db.marketplaceSettings.findUnique({ where: { companyId } }))
    ?? { companyId, platformShareBp: 1500, feePolicy: "PROPORTIONAL" as const, releaseDays: 14, affiliateCookieDays: 30, minPayoutCents: 5000, sellersEnabled: false, affiliatesEnabled: false };
}

const settingsSchema = z.object({
  platformShare: pctField("a taxa da plataforma"),
  feePolicy: z.enum(["PROPORTIONAL", "PLATFORM", "SELLER"]),
  releaseDays: z.coerce.number().int().min(0, "Mínimo 0 dias.").max(180),
  affiliateCookieDays: z.coerce.number().int().min(1).max(180),
  minPayout: z.string().trim().min(1).transform((v) => Math.round(Number(v.replace(/\./g, "").replace(",", ".")) * 100)).refine((v) => Number.isFinite(v) && v >= 0, "Valor inválido."),
  sellersEnabled: z.string().optional().transform((v) => v === "on" || v === "1"),
  affiliatesEnabled: z.string().optional().transform((v) => v === "on" || v === "1"),
});

export async function saveSettings(ctx: AuthContext, input: unknown) {
  assertCan(ctx, "marketplace.manage");
  const d = settingsSchema.parse(input);
  const data = { platformShareBp: d.platformShare, feePolicy: d.feePolicy, releaseDays: d.releaseDays, affiliateCookieDays: d.affiliateCookieDays, minPayoutCents: d.minPayout, sellersEnabled: d.sellersEnabled, affiliatesEnabled: d.affiliatesEnabled };
  await db.marketplaceSettings.upsert({ where: { companyId: ctx.companyId! }, create: { ...data, companyId: ctx.companyId! }, update: data });
  await audit({ action: "marketplace.settings_updated", companyId: ctx.companyId, actorUserId: ctx.userId, entityType: "marketplace", metadata: data, ip: ctx.ip, userAgent: ctx.userAgent });
}

// ───────────── cadastro do parceiro

const partnerSchema = z.object({
  tradeName: z.string().trim().min(2, "Informe o nome comercial.").max(120),
  documentType: z.enum(["CPF", "CNPJ"]),
  document: z.string().trim(),
  phone: z.string().trim().max(30).optional().transform((v) => v || null),
  area: z.string().trim().max(120).optional().transform((v) => v || null),
  bio: z.string().trim().max(3000).optional().transform((v) => v || null),
}).superRefine((d, c) => {
  const ok = d.documentType === "CPF" ? isValidCpf(d.document) : isValidCnpj(d.document);
  if (!ok) c.addIssue({ code: "custom", path: ["document"], message: `${d.documentType} inválido.` });
});

export async function myPartner(ctx: AuthContext) {
  if (!ctx.companyId) return null;
  return db.partner.findUnique({ where: { companyId_userId: { companyId: ctx.companyId, userId: ctx.userId } } });
}

function newCode() {
  return randomBytes(5).toString("base64url").replace(/[^A-Za-z0-9]/g, "").slice(0, 7).toUpperCase().padEnd(7, "X");
}

/** Solicita (ou atualiza) o cadastro como vendedor e/ou afiliado. A aprovação é da administração. */
export async function applyPartner(ctx: AuthContext, kind: "seller" | "affiliate", input: unknown) {
  if (!ctx.companyId) throw forbidden("Selecione uma empresa.");
  assertCan(ctx, kind === "seller" ? "marketplace.sell" : "affiliate.self");
  const st = await getSettings(ctx.companyId);
  if (kind === "seller" ? !st.sellersEnabled : !st.affiliatesEnabled) throw invalid(kind === "seller" ? "A venda por parceiros não está habilitada nesta escola." : "O programa de afiliados não está habilitado nesta escola.");
  const d = partnerSchema.parse(input);
  const companyId = ctx.companyId;
  const existing = await myPartner(ctx);
  const doc = onlyDigits(d.document);
  const base = { tradeName: d.tradeName, documentType: d.documentType, documentEnc: encrypt(doc), documentLast4: doc.slice(-4), phone: d.phone, area: d.area, bio: d.bio };
  const roleData: Prisma.PartnerUncheckedUpdateInput = kind === "seller"
    ? (!existing?.sellerStatus || existing.sellerStatus === "REJECTED" ? { sellerStatus: "PENDING" } : {})
    : (!existing?.affiliateStatus || existing.affiliateStatus === "REJECTED" ? { affiliateStatus: "PENDING", affiliateCode: existing?.affiliateCode ?? newCode() } : {});
  const p = existing
    ? await db.partner.update({ where: { id: existing.id }, data: { ...base, ...roleData } })
    : await db.partner.create({ data: { ...base, ...(roleData as object), companyId, userId: ctx.userId } as Prisma.PartnerUncheckedCreateInput });
  await audit({ action: kind === "seller" ? "partner.seller_applied" : "partner.affiliate_applied", companyId, actorUserId: ctx.userId, entityType: "partner", entityId: p.id, ip: ctx.ip, userAgent: ctx.userAgent });
  return p;
}

/** Abre a conta de recebimento no provedor (a validação cadastral é feita pelo provedor). */
export async function connectPayoutAccount(ctx: AuthContext) {
  const p = await myPartner(ctx);
  if (!p) throw invalid("Faça seu cadastro primeiro.");
  if (p.sellerStatus !== "APPROVED" && p.affiliateStatus !== "APPROVED") throw forbidden("A conta de recebimento é liberada após a aprovação do cadastro.");
  const provider = getPayoutProvider();
  if (!provider) throw invalid("Nenhum provedor de repasses está configurado nesta plataforma. Os repasses serão registrados pela equipe financeira.");
  const r = await provider.connectAccount({ partnerId: p.id, name: p.tradeName, documentType: p.documentType });
  await db.partner.update({ where: { id: p.id }, data: { payoutProvider: provider.name, payoutAccountId: r.accountId, payoutStatus: r.status } });
  await audit({ action: "partner.payout_account_connected", companyId: p.companyId, actorUserId: ctx.userId, entityType: "partner", entityId: p.id, metadata: { provider: provider.name, status: r.status } });
}

// ───────────── administração

export async function listPartners(ctx: AuthContext) {
  assertCan(ctx, "marketplace.manage");
  return db.partner.findMany({
    where: { companyId: ctx.companyId! }, orderBy: { createdAt: "desc" },
    include: { user: { select: { name: true, email: true } }, _count: { select: { courses: true, affiliateOrders: true } } },
  });
}

export async function setPartnerStatus(ctx: AuthContext, id: string, kind: "seller" | "affiliate", status: "APPROVED" | "SUSPENDED" | "REJECTED", note?: string) {
  assertCan(ctx, "marketplace.manage");
  const p = await db.partner.findFirst({ where: { id, companyId: ctx.companyId! }, include: { user: true } });
  if (!p) throw notFound("Parceiro não encontrado.");
  if ((kind === "seller" ? p.sellerStatus : p.affiliateStatus) === null) throw invalid("Este parceiro não solicitou esta modalidade.");
  if (status !== "APPROVED" && !note?.trim()) throw invalid("Informe o motivo ao parceiro.");
  await db.$transaction(async (tx) => {
    await tx.partner.update({ where: { id }, data: kind === "seller" ? { sellerStatus: status, statusNote: note?.trim() || null } : { affiliateStatus: status, statusNote: note?.trim() || null } });
    await audit({ action: `partner.${kind}_${status.toLowerCase()}`, companyId: p.companyId, actorUserId: ctx.userId, entityType: "partner", entityId: id, metadata: { note: note ?? null }, ip: ctx.ip, userAgent: ctx.userAgent }, tx);
  });
  const label = kind === "seller" ? "vendedor" : "afiliado";
  await sendMail({
    to: p.user.email,
    subject: status === "APPROVED" ? `Cadastro de ${label} aprovado` : `Cadastro de ${label}: ${PARTNER_STATUS[status].toLowerCase()}`,
    text: `Olá, ${p.user.name.split(" ")[0]}.\n\n${status === "APPROVED" ? `Seu cadastro de ${label} foi aprovado. Conecte sua conta de recebimento no painel.` : `Situação do cadastro de ${label}: ${PARTNER_STATUS[status]}.\nMotivo: ${note}`}\n\n${appUrl(kind === "seller" ? "/painel/vendedor" : "/painel/afiliado")}`,
  });
}

export async function setSellerShare(ctx: AuthContext, id: string, value: string) {
  assertCan(ctx, "marketplace.manage");
  const v = value.trim();
  const bp = v ? pctToBp(v) : null;
  if (bp !== null && (!Number.isFinite(bp) || bp < 0 || bp > 10000)) throw invalid("Percentual inválido.");
  const r = await db.partner.updateMany({ where: { id, companyId: ctx.companyId! }, data: { sellerShareBp: bp } });
  if (!r.count) throw notFound();
  await audit({ action: "partner.share_changed", companyId: ctx.companyId, actorUserId: ctx.userId, entityType: "partner", entityId: id, metadata: { sellerShareBp: bp } });
}

/** Produtos: vendedor responsável, coprodutores e comissão de afiliados de cada curso. */
export async function listProducts(ctx: AuthContext) {
  assertCan(ctx, "marketplace.manage");
  return db.course.findMany({
    where: { companyId: ctx.companyId!, isTemplate: false }, orderBy: { title: "asc" },
    select: { id: true, title: true, status: true, priceCents: true, promoPriceCents: true, sellerId: true, affiliateBp: true, owner: { select: { name: true } }, coproducers: { include: { partner: { select: { tradeName: true } } } } },
  });
}

const productSchema = z.object({
  sellerId: z.string().optional().transform((v) => v || null),
  affiliate: z.string().trim().optional().transform((v) => (v ? pctToBp(v) : null)).refine((v) => v === null || (Number.isFinite(v) && v >= 0 && v <= 10000), "Comissão de afiliado inválida."),
  coproducers: z.array(z.object({ partnerId: z.string().min(1), share: z.string().trim().min(1).transform(pctToBp) })).default([]),
});

export async function saveProduct(ctx: AuthContext, courseId: string, input: unknown) {
  assertCan(ctx, "marketplace.manage");
  const d = productSchema.parse(input);
  const course = await db.course.findFirst({ where: { id: courseId, companyId: ctx.companyId! } });
  if (!course) throw notFound("Curso não encontrado.");
  const ids = [d.sellerId, ...d.coproducers.map((c) => c.partnerId)].filter(Boolean) as string[];
  const partners = await db.partner.findMany({ where: { id: { in: ids }, companyId: ctx.companyId!, sellerStatus: "APPROVED" } });
  if (partners.length !== new Set(ids).size) throw invalid("Vendedor e coprodutores precisam ter cadastro de vendedor aprovado.");
  if (d.coproducers.length && !d.sellerId) throw invalid("Coprodutores dividem a parte de um vendedor: escolha o vendedor.");
  if (d.coproducers.some((c) => c.partnerId === d.sellerId)) throw invalid("O vendedor não pode ser coprodutor do próprio curso.");
  if (d.coproducers.some((c) => !(c.share > 0 && c.share <= 10000))) throw invalid("Percentual de coprodutor inválido.");
  if (d.coproducers.reduce((s, c) => s + c.share, 0) > 10000) throw invalid("Os coprodutores somam mais de 100% da parte do vendedor.");
  await db.$transaction(async (tx) => {
    await tx.course.update({ where: { id: courseId }, data: { sellerId: d.sellerId, affiliateBp: d.affiliate } });
    await tx.courseCoproducer.deleteMany({ where: { courseId } });
    if (d.coproducers.length) await tx.courseCoproducer.createMany({ data: d.coproducers.map((c) => ({ courseId, partnerId: c.partnerId, shareBp: c.share })) });
    await audit({ action: "marketplace.product_updated", companyId: ctx.companyId, actorUserId: ctx.userId, entityType: "course", entityId: courseId, metadata: { sellerId: d.sellerId, affiliateBp: d.affiliate, coproducers: d.coproducers } }, tx);
  });
}

/** Garante que o parceiro existe e pertence ao usuário (painéis próprios). */
export async function ownPartner(ctx: AuthContext, kind: "seller" | "affiliate") {
  assertCan(ctx, kind === "seller" ? "marketplace.sell" : "affiliate.self");
  const p = await myPartner(ctx);
  if (!p || (kind === "seller" ? !p.sellerStatus : !p.affiliateStatus)) return null;
  return p;
}

export function maskDoc(p: { documentType: string; documentLast4: string }) {
  return p.documentType === "CPF" ? `***.***.*${p.documentLast4.slice(0, 2)}-${p.documentLast4.slice(2)}` : `**.***.***/****-${p.documentLast4.slice(2)}`;
}

export const isAdmin = (ctx: AuthContext) => can(ctx, "marketplace.manage");
