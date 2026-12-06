import { z } from "zod";
import type { Prisma, SaasInterval } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { conflict, forbidden, invalid, notFound } from "@/lib/errors";
import { assertCan, can, type AuthContext } from "@/lib/rbac/context";
import { appUrl, sendMail } from "@/lib/mail";
import { companyUsage, planLimit, type LimitKind } from "./limits";

type Tx = Prisma.TransactionClient;
const DAY = 86_400_000;

export const INTERVAL: Record<SaasInterval, { label: string; months: number }> = {
  MONTHLY: { label: "Mensal", months: 1 },
  QUARTERLY: { label: "Trimestral", months: 3 },
  SEMIANNUAL: { label: "Semestral", months: 6 },
  YEARLY: { label: "Anual", months: 12 },
};
export const SUB_STATUS = { TRIAL: "Período de teste", ACTIVE: "Ativa", PAST_DUE: "Fatura em atraso", CANCELLED: "Cancelada" } as const;
export const INVOICE_STATUS = { OPEN: "Em aberto", PAID: "Paga", VOID: "Cancelada" } as const;

export function addPeriod(d: Date, interval: SaasInterval) {
  const x = new Date(d);
  x.setUTCMonth(x.getUTCMonth() + INTERVAL[interval].months);
  return x;
}

function assertPlatform(ctx: AuthContext) {
  if (!can(ctx, "platform.companies.manage")) throw forbidden();
}

// ───────────── planos

const optInt = (max: number, msg: string) => z.string().trim().optional().transform((v) => (v ? Number(v.replace(/\./g, "")) : null))
  .refine((v) => v === null || (Number.isInteger(v) && v >= 0 && v <= max), msg);

const planSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome do plano.").max(80),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use letras minúsculas, números e hífens.").max(60),
  description: z.string().trim().max(1000).optional().transform((v) => v || null),
  price: z.string().trim().min(1, "Informe o preço.").transform((v) => Math.round(Number(v.replace(/\./g, "").replace(",", ".")) * 100)).refine((v) => Number.isFinite(v) && v >= 0 && v <= 100_000_000, "Preço inválido."),
  interval: z.enum(["MONTHLY", "QUARTERLY", "SEMIANNUAL", "YEARLY"]),
  trialDays: z.coerce.number().int().min(0).max(90).default(0),
  maxStudents: optInt(10_000_000, "Quantidade de alunos inválida."),
  maxCourses: optInt(1_000_000, "Quantidade de cursos inválida."),
  storageMb: optInt(100_000_000, "Armazenamento inválido."),
  aiTokensMonthly: optInt(2_000_000_000, "Limite de IA inválido."),
  customDomain: z.string().optional().transform((v) => v === "on"),
  whiteLabel: z.string().optional().transform((v) => v === "on"),
  sortOrder: z.coerce.number().int().min(0).max(1000).default(0),
});

export async function listPlans(ctx: AuthContext) {
  assertPlatform(ctx);
  return db.saasPlan.findMany({ orderBy: [{ sortOrder: "asc" }, { priceCents: "asc" }], include: { _count: { select: { subscriptions: { where: { status: { not: "CANCELLED" } } } } } } });
}

export async function getPlan(ctx: AuthContext, id: string) {
  assertPlatform(ctx);
  const p = await db.saasPlan.findUnique({ where: { id } });
  if (!p) throw notFound("Plano não encontrado.");
  return p;
}

export async function savePlan(ctx: AuthContext, id: string | null, input: unknown) {
  assertPlatform(ctx);
  const { price, ...d } = planSchema.parse(input);
  const data = { ...d, priceCents: price };
  try {
    const p = id ? await db.saasPlan.update({ where: { id }, data }) : await db.saasPlan.create({ data });
    await audit({ action: id ? "saas.plan_updated" : "saas.plan_created", companyId: null, actorUserId: ctx.userId, entityType: "saas_plan", entityId: p.id, metadata: { name: p.name, priceCents: p.priceCents } });
    return p;
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") throw conflict("Já existe um plano com este identificador.");
    if ((e as { code?: string }).code === "P2025") throw notFound("Plano não encontrado.");
    throw e;
  }
}

export async function setPlanActive(ctx: AuthContext, id: string, active: boolean) {
  assertPlatform(ctx);
  await db.saasPlan.update({ where: { id }, data: { active } });
  await audit({ action: active ? "saas.plan_activated" : "saas.plan_deactivated", companyId: null, actorUserId: ctx.userId, entityType: "saas_plan", entityId: id });
}

// ───────────── assinatura da empresa

async function companyAdmins(companyId: string) {
  const ms = await db.membership.findMany({ where: { companyId, status: "ACTIVE", role: { key: "company_admin" } }, include: { user: { select: { email: true, name: true } } } });
  return ms.map((m) => m.user);
}

async function platformManagers() {
  return db.user.findMany({ where: { status: "ACTIVE", platformRole: { key: { in: ["owner", "superadmin"] } } }, select: { email: true, name: true } });
}

async function notifyAdmins(companyId: string, subject: string, text: string) {
  for (const u of await companyAdmins(companyId)) await sendMail({ to: u.email, subject, text: `Olá, ${u.name.split(" ")[0]}.\n\n${text}\n\nDetalhes: ${appUrl("/painel/meu-plano")}` }).catch(() => undefined);
}

const assignSchema = z.object({
  planId: z.string().min(1, "Escolha o plano."),
  mode: z.enum(["trial", "active"]),
  notes: z.string().trim().max(500).optional().transform((v) => v || null),
});

/**
 * Define (ou troca) o plano da empresa. O novo plano vale na hora para os limites;
 * o valor novo entra na próxima fatura. Em "ativo", gera a fatura do primeiro período.
 */
export async function assignPlan(ctx: AuthContext, companyId: string, input: unknown) {
  assertPlatform(ctx);
  const d = assignSchema.parse(input);
  const company = await db.company.findUnique({ where: { id: companyId } });
  if (!company) throw notFound("Empresa não encontrada.");
  const plan = await db.saasPlan.findUnique({ where: { id: d.planId } });
  if (!plan || !plan.active) throw invalid("Plano inválido ou inativo.");
  const now = new Date();
  const current = await db.companySubscription.findUnique({ where: { companyId } });
  await db.$transaction(async (tx) => {
    if (current && current.status !== "CANCELLED") {
      // Troca de plano: mantém o período vigente.
      await tx.companySubscription.update({ where: { companyId }, data: { planId: plan.id, requestedPlanId: null, notes: d.notes ?? current.notes } });
      await audit({ action: "saas.plan_changed", companyId, actorUserId: ctx.userId, entityType: "company", entityId: companyId, metadata: { from: current.planId, to: plan.id } }, tx);
      return;
    }
    if (d.mode === "trial") {
      if (!plan.trialDays) throw invalid("Este plano não tem período de teste.");
      const end = new Date(now.getTime() + plan.trialDays * DAY);
      const data = { planId: plan.id, status: "TRIAL" as const, trialEndsAt: end, currentPeriodStart: now, currentPeriodEnd: end, cancelledAt: null, requestedPlanId: null, notes: d.notes };
      await tx.companySubscription.upsert({ where: { companyId }, create: { companyId, ...data }, update: data });
    } else {
      const end = addPeriod(now, plan.interval);
      const data = { planId: plan.id, status: "ACTIVE" as const, trialEndsAt: null, currentPeriodStart: now, currentPeriodEnd: end, cancelledAt: null, requestedPlanId: null, notes: d.notes };
      await tx.companySubscription.upsert({ where: { companyId }, create: { companyId, ...data }, update: data });
      await createInvoice(tx, companyId, plan, now, end, new Date(now.getTime() + 7 * DAY));
    }
    await audit({ action: "saas.subscription_started", companyId, actorUserId: ctx.userId, entityType: "company", entityId: companyId, metadata: { planId: plan.id, mode: d.mode } }, tx);
  });
  await notifyAdmins(companyId, `Plano ${plan.name} ativado na plataforma`, current && current.status !== "CANCELLED"
    ? `O plano de ${company.name} foi alterado para ${plan.name}. Os novos limites já valem; o novo valor entra na próxima fatura.`
    : d.mode === "trial" ? `${company.name} está no período de teste do plano ${plan.name} por ${plan.trialDays} dias.` : `${company.name} passou a usar o plano ${plan.name}. A primeira fatura está disponível.`);
}

async function createInvoice(tx: Tx, companyId: string, plan: { id: string; priceCents: number }, periodStart: Date, periodEnd: Date, dueAt: Date) {
  const exists = await tx.saasInvoice.findUnique({ where: { companyId_periodStart: { companyId, periodStart } } });
  if (exists) return null;
  return tx.saasInvoice.create({ data: { companyId, planId: plan.id, periodStart, periodEnd, amountCents: plan.priceCents, dueAt } });
}

export async function cancelSubscription(ctx: AuthContext, companyId: string) {
  assertPlatform(ctx);
  await db.$transaction(async (tx) => {
    const r = await tx.companySubscription.updateMany({ where: { companyId, status: { not: "CANCELLED" } }, data: { status: "CANCELLED", cancelledAt: new Date() } });
    if (!r.count) throw invalid("A empresa não tem assinatura ativa.");
    await tx.saasInvoice.updateMany({ where: { companyId, status: "OPEN" }, data: { status: "VOID" } });
    await audit({ action: "saas.subscription_cancelled", companyId, actorUserId: ctx.userId, entityType: "company", entityId: companyId }, tx);
  });
  await notifyAdmins(companyId, "Assinatura da plataforma cancelada", "A assinatura da sua empresa na plataforma foi cancelada. Os dados continuam preservados, mas não é possível cadastrar novos alunos, cursos ou arquivos.");
}

/** Remove a assinatura (a empresa volta a ser de uso interno, sem limites). */
export async function removeSubscription(ctx: AuthContext, companyId: string) {
  assertPlatform(ctx);
  const open = await db.saasInvoice.count({ where: { companyId, status: "OPEN" } });
  if (open) throw invalid("Cancele as faturas em aberto antes.");
  await db.companySubscription.deleteMany({ where: { companyId } });
  await audit({ action: "saas.subscription_removed", companyId, actorUserId: ctx.userId, entityType: "company", entityId: companyId });
}

const paidSchema = z.object({ note: z.string().trim().min(3, "Informe como o pagamento foi recebido (ex.: Pix, boleto, nº do comprovante).").max(300) });

/**
 * Baixa manual de fatura (pagamento recebido fora da plataforma). A cobrança automática
 * recorrente depende do provedor de pagamentos real e ainda não está ativa.
 */
export async function markInvoicePaid(ctx: AuthContext, invoiceId: string, input: unknown) {
  assertPlatform(ctx);
  const d = paidSchema.parse(input);
  await db.$transaction(async (tx) => {
    const inv = await tx.saasInvoice.findUnique({ where: { id: invoiceId } });
    if (!inv) throw notFound("Fatura não encontrada.");
    if (inv.status !== "OPEN") throw invalid("Esta fatura não está em aberto.");
    await tx.saasInvoice.update({ where: { id: inv.id }, data: { status: "PAID", paidAt: new Date(), paidNote: d.note } });
    const sub = await tx.companySubscription.findUnique({ where: { companyId: inv.companyId } });
    if (sub && sub.status !== "CANCELLED" && inv.periodStart <= new Date()) {
      const later = inv.periodEnd > sub.currentPeriodEnd;
      await tx.companySubscription.update({ where: { companyId: inv.companyId }, data: { status: "ACTIVE", trialEndsAt: null, ...(later ? { currentPeriodStart: inv.periodStart, currentPeriodEnd: inv.periodEnd } : {}) } });
    }
    await audit({ action: "saas.invoice_paid", companyId: inv.companyId, actorUserId: ctx.userId, entityType: "saas_invoice", entityId: inv.id, metadata: { number: inv.number, amountCents: inv.amountCents, note: d.note } }, tx);
  });
}

export async function voidInvoice(ctx: AuthContext, invoiceId: string) {
  assertPlatform(ctx);
  const inv = await db.saasInvoice.findUnique({ where: { id: invoiceId } });
  if (!inv || inv.status !== "OPEN") throw invalid("Só faturas em aberto podem ser canceladas.");
  await db.saasInvoice.update({ where: { id: invoiceId }, data: { status: "VOID" } });
  await audit({ action: "saas.invoice_voided", companyId: inv.companyId, actorUserId: ctx.userId, entityType: "saas_invoice", entityId: inv.id, metadata: { number: inv.number } });
}

/**
 * Rotina do worker: gera a fatura do próximo período 7 dias antes do fim, encerra o teste,
 * renova o período quando a fatura seguinte está paga e marca atraso. Não suspende a empresa
 * automaticamente: a suspensão é decisão do proprietário.
 */
export async function billingCycle(now = new Date()) {
  let invoices = 0, renewed = 0, overdue = 0;
  const soon = new Date(now.getTime() + 7 * DAY);
  const subs = await db.companySubscription.findMany({ where: { status: { not: "CANCELLED" }, currentPeriodEnd: { lte: soon } }, include: { plan: true, company: { select: { name: true } } } });
  for (const s of subs) {
    const start = s.currentPeriodEnd, end = addPeriod(start, s.plan.interval);
    const inv = await db.$transaction((tx) => createInvoice(tx, s.companyId, s.plan, start, end, start));
    if (inv) {
      invoices++;
      await notifyAdmins(s.companyId, `Fatura nº ${inv.number} da plataforma`, `A fatura do plano ${s.plan.name} (${(inv.amountCents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}) vence em ${start.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}.`);
    }
    if (s.currentPeriodEnd <= now) {
      const paid = await db.saasInvoice.findFirst({ where: { companyId: s.companyId, periodStart: s.currentPeriodEnd, status: "PAID" } });
      if (paid) {
        await db.companySubscription.update({ where: { companyId: s.companyId }, data: { status: "ACTIVE", trialEndsAt: null, currentPeriodStart: paid.periodStart, currentPeriodEnd: paid.periodEnd } });
        renewed++;
      } else if (s.status !== "PAST_DUE") {
        await db.companySubscription.update({ where: { companyId: s.companyId }, data: { status: "PAST_DUE" } });
        await audit({ action: "saas.subscription_past_due", companyId: s.companyId, entityType: "company", entityId: s.companyId });
        await notifyAdmins(s.companyId, "Fatura da plataforma em atraso", `${s.status === "TRIAL" ? "O período de teste terminou" : "O período contratado terminou"} e a fatura seguinte ainda não foi paga. Regularize para evitar a suspensão do ambiente.`);
        for (const m of await platformManagers()) await sendMail({ to: m.email, subject: `[SaaS] ${s.company.name} com fatura em atraso`, text: `Assinatura de ${s.company.name} (plano ${s.plan.name}) está em atraso.\n\n${appUrl(`/painel/empresas/${s.companyId}`)}` }).catch(() => undefined);
        overdue++;
      }
    }
  }
  return { invoices, renewed, overdue };
}

// ───────────── visão da empresa ("Meu plano")

export type UsageRow = { kind: LimitKind; used: number; limit: number | null };

export async function myPlan(ctx: AuthContext) {
  assertCan(ctx, "company.settings");
  const companyId = ctx.companyId!;
  const [sub, usage, invoices, plans] = await Promise.all([
    db.companySubscription.findUnique({ where: { companyId }, include: { plan: true } }),
    companyUsage(companyId),
    db.saasInvoice.findMany({ where: { companyId }, orderBy: { periodStart: "desc" }, take: 24, include: { plan: { select: { name: true } } } }),
    db.saasPlan.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { priceCents: "asc" }] }),
  ]);
  const rows: UsageRow[] = (["students", "courses", "storage", "ai"] as LimitKind[]).map((kind) => ({
    kind,
    used: kind === "students" ? usage.students : kind === "courses" ? usage.courses : kind === "storage" ? usage.storageBytes : usage.aiTokens,
    limit: sub ? planLimit(sub.plan, kind) : null,
  }));
  return { sub, rows, invoices, plans };
}

export async function requestPlanChange(ctx: AuthContext, planId: string) {
  assertCan(ctx, "company.settings");
  const companyId = ctx.companyId!;
  const sub = await db.companySubscription.findUnique({ where: { companyId }, include: { plan: true, company: { select: { name: true } } } });
  if (!sub || sub.status === "CANCELLED") throw invalid("A empresa não tem assinatura ativa. Fale com a administração da plataforma.");
  const plan = await db.saasPlan.findUnique({ where: { id: planId } });
  if (!plan || !plan.active) throw invalid("Plano inválido.");
  if (plan.id === sub.planId) throw invalid("Este já é o plano atual.");
  await db.companySubscription.update({ where: { companyId }, data: { requestedPlanId: plan.id } });
  await audit({ action: "saas.plan_change_requested", companyId, actorUserId: ctx.userId, entityType: "company", entityId: companyId, metadata: { from: sub.planId, to: plan.id } });
  for (const m of await platformManagers()) {
    await sendMail({ to: m.email, subject: `[SaaS] ${sub.company.name} pediu o plano ${plan.name}`, text: `${sub.company.name} pediu a troca do plano ${sub.plan.name} para ${plan.name}.\n\nAprove em: ${appUrl(`/painel/empresas/${companyId}`)}` }).catch(() => undefined);
  }
}

// ───────────── visão do proprietário

export async function companyBilling(ctx: AuthContext, companyId: string) {
  assertPlatform(ctx);
  const [sub, usage, invoices] = await Promise.all([
    db.companySubscription.findUnique({ where: { companyId }, include: { plan: true } }),
    companyUsage(companyId),
    db.saasInvoice.findMany({ where: { companyId }, orderBy: { periodStart: "desc" }, take: 24 }),
  ]);
  const requested = sub?.requestedPlanId ? await db.saasPlan.findUnique({ where: { id: sub.requestedPlanId }, select: { id: true, name: true } }) : null;
  return { sub, usage, invoices, requested };
}

/** Indicadores do SaaS calculados a partir dos registros (receita recorrente mensal = assinaturas ativas ÷ meses do ciclo). */
export async function saasOverview(ctx: AuthContext) {
  assertPlatform(ctx);
  const [subs, open, paid30, companies] = await Promise.all([
    db.companySubscription.findMany({ include: { plan: { select: { priceCents: true, interval: true } } } }),
    db.saasInvoice.aggregate({ where: { status: "OPEN" }, _sum: { amountCents: true }, _count: true }),
    db.saasInvoice.aggregate({ where: { status: "PAID", paidAt: { gte: new Date(Date.now() - 30 * DAY) } }, _sum: { amountCents: true } }),
    db.company.count(),
  ]);
  const by = (st: string) => subs.filter((s) => s.status === st).length;
  const mrr = subs.filter((s) => s.status === "ACTIVE" || s.status === "PAST_DUE").reduce((t, s) => t + s.plan.priceCents / INTERVAL[s.plan.interval].months, 0);
  return { companies, internal: companies - subs.length, trial: by("TRIAL"), active: by("ACTIVE"), pastDue: by("PAST_DUE"), cancelled: by("CANCELLED"), mrrCents: Math.round(mrr), openCents: open._sum.amountCents ?? 0, openCount: open._count, paid30Cents: paid30._sum.amountCents ?? 0 };
}

export async function recentInvoices(ctx: AuthContext) {
  assertPlatform(ctx);
  return db.saasInvoice.findMany({ where: { status: "OPEN" }, orderBy: { dueAt: "asc" }, take: 50, include: { company: { select: { id: true, name: true } }, plan: { select: { name: true } } } });
}
