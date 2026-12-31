import { currentKey, reopenedStatus } from "@/server/enrollments";
import { z } from "zod";
import type { Prisma, SubscriptionInterval } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { notify } from "@/server/notifications";
import { AppError, conflict, forbidden, invalid, notFound } from "@/lib/errors";
import { can, assertCan, type AuthContext } from "@/lib/rbac/context";
import { getPaymentProvider, providerByName, PaymentConfigError, type ProviderSubscription, type ProviderSubscriptionCharge } from "@/lib/payments";
import { rateLimit } from "@/lib/ratelimit";
import { log } from "@/lib/log";

/**
 * Assinaturas e clube: a pessoa assina um plano (cursos escolhidos ou o catálogo todo) e paga todo mês,
 * trimestre ou ano. Cada cobrança aprovada estende o acesso por mais um período; cancelar mantém o acesso
 * até o fim do período já pago. As matrículas criadas pela assinatura têm origem SUBSCRIPTION e vencem sozinhas.
 */

type Tx = Prisma.TransactionClient;

export const INTERVAL_MONTHS: Record<SubscriptionInterval, number> = { MONTHLY: 1, QUARTERLY: 3, YEARLY: 12 };
export const INTERVAL_LABEL: Record<SubscriptionInterval, string> = { MONTHLY: "por mês", QUARTERLY: "por trimestre", YEARLY: "por ano" };
/** Dias de tolerância depois do fim do período, para a cobrança seguinte ser processada sem cortar o acesso. */
export const GRACE_DAYS = 3;

/** Soma meses sem estourar o mês: 31/01 + 1 mês = último dia de fevereiro. */
export function addMonths(d: Date, months: number) {
  const x = new Date(d);
  const day = x.getUTCDate();
  x.setUTCDate(1);
  x.setUTCMonth(x.getUTCMonth() + months);
  const last = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate();
  x.setUTCDate(Math.min(day, last));
  return x;
}
const withGrace = (d: Date) => new Date(d.getTime() + GRACE_DAYS * 86400_000);

// ───────────────────────────────────────────── planos (painel)

const reais = (v: string) => Math.round(Number(v.replace(/\./g, "").replace(",", ".")) * 100);
const planSchema = z.object({
  name: z.string().trim().min(3, "Dê um nome ao plano.").max(120),
  description: z.string().trim().max(2000).optional().default(""),
  price: z.string().trim().min(1, "Informe o preço.").transform(reais).refine((v) => Number.isFinite(v) && v >= 500 && v <= 10_000_000, "Preço entre R$ 5,00 e R$ 100.000,00."),
  interval: z.enum(["MONTHLY", "QUARTERLY", "YEARLY"]),
  allCourses: z.string().optional().transform((v) => v === "1" || v === "on"),
});

export async function listPlans(ctx: AuthContext) {
  assertCan(ctx, "sales.manage");
  return db.subscriptionPlan.findMany({
    where: { companyId: ctx.companyId! }, orderBy: { createdAt: "asc" },
    include: { courses: { include: { course: { select: { id: true, title: true } } } }, _count: { select: { subscriptions: { where: { status: "ACTIVE" } } } } },
  });
}

export async function savePlan(ctx: AuthContext, id: string | null, input: unknown, courseIds: string[]) {
  assertCan(ctx, "sales.manage");
  const companyId = ctx.companyId!;
  const d = planSchema.parse(input);
  const ids = [...new Set(courseIds.filter(Boolean))];
  const valid = await db.course.findMany({ where: { id: { in: ids }, companyId, isTemplate: false }, select: { id: true } });
  if (valid.length !== ids.length) throw invalid("Há cursos que não pertencem a esta empresa.");
  if (!d.allCourses && !ids.length) throw invalid("Escolha os cursos do plano ou marque \"todos os cursos\".");
  const plan = await db.$transaction(async (tx) => {
    const data = { name: d.name, description: d.description || null, priceCents: d.price, interval: d.interval, allCourses: d.allCourses };
    const p = id
      ? await tx.subscriptionPlan.update({ where: { id: (await tx.subscriptionPlan.findFirstOrThrow({ where: { id, companyId }, select: { id: true } })).id }, data })
      : await tx.subscriptionPlan.create({ data: { ...data, companyId } });
    await tx.subscriptionPlanCourse.deleteMany({ where: { planId: p.id } });
    if (!d.allCourses && ids.length) await tx.subscriptionPlanCourse.createMany({ data: ids.map((courseId) => ({ planId: p.id, courseId })) });
    await audit({ action: id ? "subscription_plan.updated" : "subscription_plan.created", companyId, actorUserId: ctx.userId, entityType: "subscription_plan", entityId: p.id, metadata: { price: d.price, interval: d.interval, allCourses: d.allCourses, courses: ids.length }, ip: ctx.ip, userAgent: ctx.userAgent }, tx);
    return p;
  });
  // Quem já assina passa a ter os cursos novos do plano (o preço novo vale só para novas assinaturas).
  await syncPlan(plan.id);
  return plan;
}

export async function setPlanActive(ctx: AuthContext, id: string, active: boolean) {
  assertCan(ctx, "sales.manage");
  const r = await db.subscriptionPlan.updateMany({ where: { id, companyId: ctx.companyId! }, data: { active } });
  if (!r.count) throw notFound("Plano não encontrado.");
  await audit({ action: active ? "subscription_plan.activated" : "subscription_plan.deactivated", companyId: ctx.companyId, actorUserId: ctx.userId, entityType: "subscription_plan", entityId: id, ip: ctx.ip, userAgent: ctx.userAgent });
}

export async function listSubscribers(ctx: AuthContext) {
  assertCan(ctx, "sales.manage");
  return db.subscription.findMany({
    where: { companyId: ctx.companyId!, status: { not: "PENDING" } }, orderBy: { updatedAt: "desc" }, take: 100,
    include: { plan: { select: { name: true } }, user: { select: { name: true, email: true } } },
  });
}

// ───────────────────────────────────────────── vitrine e assinatura

export async function publicPlans(companyId: string) {
  return db.subscriptionPlan.findMany({
    where: { companyId, active: true }, orderBy: { priceCents: "asc" },
    include: { courses: { where: { course: { status: "PUBLISHED" } }, include: { course: { select: { id: true, title: true, slug: true } } } } },
  });
}

export async function subscribe(ctx: AuthContext, planId: string, baseUrl: string) {
  if (!ctx.companyId) throw forbidden("Selecione uma empresa.");
  if (!can(ctx, "learning.self")) throw forbidden("Sua conta não pode assinar planos nesta empresa.");
  await rateLimit(`subscribe:${ctx.userId}`, 10, 3600_000);
  const plan = await db.subscriptionPlan.findFirst({ where: { id: planId, companyId: ctx.companyId, active: true } });
  if (!plan) throw notFound("Plano indisponível.");
  const current = await db.subscription.findFirst({ where: { userId: ctx.userId, planId: plan.id, status: { in: ["ACTIVE", "PAUSED"] } } });
  if (current) throw conflict("Você já assina este plano.");
  let provider;
  try { provider = getPaymentProvider(); }
  catch (e) { if (e instanceof PaymentConfigError) throw invalid("Os pagamentos on-line ainda não estão configurados nesta plataforma. Fale com a escola."); throw e; }
  const user = await db.user.findUniqueOrThrow({ where: { id: ctx.userId }, select: { email: true } });
  // Reaproveita uma tentativa pendente do mesmo plano em vez de criar várias.
  const pending = await db.subscription.findFirst({ where: { userId: ctx.userId, planId: plan.id, status: "PENDING", provider: provider.name, checkoutUrl: { not: null } } });
  if (pending?.checkoutUrl && pending.priceCents === plan.priceCents && pending.interval === plan.interval) return { subscriptionId: pending.id, url: pending.checkoutUrl };
  const sub = await db.subscription.create({
    data: { companyId: ctx.companyId, planId: plan.id, userId: ctx.userId, status: "PENDING", provider: provider.name, testMode: provider.testMode, priceCents: plan.priceCents, interval: plan.interval },
  });
  try {
    const r = await provider.createSubscription({
      subscriptionId: sub.id, reason: plan.name, payerEmail: user.email, amountCents: plan.priceCents, months: INTERVAL_MONTHS[plan.interval],
      backUrl: `${baseUrl}/assinaturas/minhas`,
    });
    await db.subscription.update({ where: { id: sub.id }, data: { providerRef: r.ref, checkoutUrl: r.url } });
    await audit({ action: "subscription.created", companyId: ctx.companyId, actorUserId: ctx.userId, entityType: "subscription", entityId: sub.id, metadata: { plan: plan.name, price: plan.priceCents }, ip: ctx.ip, userAgent: ctx.userAgent });
    return { subscriptionId: sub.id, url: r.url };
  } catch (e) {
    await db.subscription.update({ where: { id: sub.id }, data: { status: "CANCELLED", cancelledAt: new Date() } });
    log("error", "subscription.create_failed", { err: String((e as Error).message).slice(0, 300) });
    throw invalid("Não foi possível iniciar a assinatura agora. Tente novamente em instantes.");
  }
}

export async function mySubscriptions(ctx: AuthContext) {
  return db.subscription.findMany({
    where: { userId: ctx.userId, OR: [{ status: { not: "PENDING" } }, { checkoutUrl: { not: null } }] }, orderBy: { createdAt: "desc" },
    include: { plan: { select: { name: true, allCourses: true } } },
  });
}

export async function getMySubscription(ctx: AuthContext, id: string) {
  const s = await db.subscription.findFirst({ where: { id, userId: ctx.userId }, include: { plan: true } });
  if (!s) throw notFound("Assinatura não encontrada.");
  return s;
}

/** Cancela a renovação. O acesso continua até o fim do período já pago. */
export async function cancelMySubscription(ctx: AuthContext, id: string) {
  const s = await getMySubscription(ctx, id);
  if (s.status === "CANCELLED") return;
  const provider = providerByName(s.provider);
  if (s.providerRef && provider) await provider.cancelSubscription(s.providerRef);
  else if (s.providerRef && s.status !== "PENDING") throw new AppError("INVALID", "Não foi possível falar com o provedor de pagamento. Tente mais tarde.");
  await db.subscription.update({ where: { id: s.id }, data: { status: "CANCELLED", cancelledAt: new Date() } });
  await audit({ action: "subscription.cancelled", companyId: s.companyId, actorUserId: ctx.userId, entityType: "subscription", entityId: s.id, metadata: { by: "subscriber" }, ip: ctx.ip, userAgent: ctx.userAgent });
}

// ───────────────────────────────────────────── avisos do provedor

async function lockSub(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT 1::int AS locked FROM pg_advisory_xact_lock(hashtextextended(${`subscription:${id}`}, 0))`;
}

async function findByProvider(providerName: string, ref: string, subscriptionId?: string | null) {
  return (await db.subscription.findUnique({ where: { provider_providerRef: { provider: providerName, providerRef: ref } } }))
    ?? (subscriptionId ? await db.subscription.findFirst({ where: { id: subscriptionId, provider: providerName } }) : null);
}

/** Mudança de estado da assinatura no provedor (autorizada, pausada, cancelada). */
export async function applySubscriptionState(providerName: string, p: ProviderSubscription) {
  const sub = await findByProvider(providerName, p.ref, p.subscriptionId);
  if (!sub) return { ignored: "assinatura inexistente" };
  return db.$transaction(async (tx) => {
    await lockSub(tx, sub.id);
    const cur = await tx.subscription.findUniqueOrThrow({ where: { id: sub.id } });
    if (cur.status === "CANCELLED") return { status: cur.status }; // cancelada é definitiva
    // "Autorizada" só significa que há meio de pagamento; o acesso começa com a primeira cobrança aprovada.
    const status = p.status === "ACTIVE" ? (cur.currentPeriodEnd ? "ACTIVE" : "PENDING") : p.status;
    if (status !== cur.status) {
      await tx.subscription.update({ where: { id: cur.id }, data: { status, ...(status === "CANCELLED" ? { cancelledAt: new Date() } : {}), providerRef: cur.providerRef ?? p.ref } });
      await audit({ action: `subscription.${status.toLowerCase()}`, companyId: cur.companyId, entityType: "subscription", entityId: cur.id, metadata: { by: "provider" } }, tx);
    }
    return { status };
  });
}

/** Cobrança recorrente: aprovada estende o acesso por mais um período (idempotente por cobrança). */
export async function applySubscriptionCharge(providerName: string, c: ProviderSubscriptionCharge) {
  const sub = await findByProvider(providerName, c.subscriptionRef);
  if (!sub) return { ignored: "assinatura inexistente" };
  return db.$transaction(async (tx) => {
    await lockSub(tx, sub.id);
    const cur = await tx.subscription.findUniqueOrThrow({ where: { id: sub.id } });
    const seen = await tx.subscriptionCharge.findUnique({ where: { subscriptionId_providerChargeId: { subscriptionId: cur.id, providerChargeId: c.chargeId } } });
    if (seen?.approved) return { status: cur.status, duplicate: true };
    if (seen) await tx.subscriptionCharge.update({ where: { id: seen.id }, data: { approved: c.approved, amountCents: c.amountCents, chargedAt: c.chargedAt } });
    else await tx.subscriptionCharge.create({ data: { subscriptionId: cur.id, providerChargeId: c.chargeId, amountCents: c.amountCents, approved: c.approved, chargedAt: c.chargedAt } });
    if (!c.approved) return { status: cur.status };
    if (c.amountCents < cur.priceCents) {
      await audit({ action: "subscription.amount_mismatch", companyId: cur.companyId, entityType: "subscription", entityId: cur.id, metadata: { paid: c.amountCents, expected: cur.priceCents } }, tx);
      return { status: cur.status, mismatch: true };
    }
    // Recalcula a cobertura a partir de todas as cobranças aprovadas em ordem de data, para não depender da ordem dos avisos.
    const paid = await tx.subscriptionCharge.findMany({ where: { subscriptionId: cur.id, approved: true, amountCents: { gte: cur.priceCents } }, orderBy: [{ chargedAt: "asc" }, { id: "asc" }], select: { chargedAt: true } });
    let periodEnd = c.chargedAt;
    let covered: Date | null = null;
    for (const ch of paid) {
      covered = addMonths(covered && covered > ch.chargedAt ? covered : ch.chargedAt, INTERVAL_MONTHS[cur.interval]);
    }
    if (covered) periodEnd = covered;
    const status = cur.status === "CANCELLED" ? "CANCELLED" : "ACTIVE";
    await tx.subscription.update({ where: { id: cur.id }, data: { currentPeriodEnd: periodEnd, status } });
    await syncAccess(tx, cur.id);
    await notify(tx, cur.companyId, [cur.userId], cur.status === "ACTIVE"
      ? { kind: "subscription", title: "Assinatura renovada", body: `Pagamento confirmado. Seu acesso vale até ${periodEnd.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}.`, url: "/assinaturas/minhas" }
      : { kind: "subscription", title: "Assinatura ativa", body: "Pagamento confirmado. Os cursos do seu plano já estão liberados.", url: "/aprender" });
    await audit({ action: "subscription.charged", companyId: cur.companyId, actorUserId: cur.userId, entityType: "subscription", entityId: cur.id, metadata: { amount: c.amountCents, until: periodEnd.toISOString() } }, tx);
    return { status, periodEnd };
  });
}

// ───────────────────────────────────────────── acesso

async function planCourseIds(tx: Tx, plan: { id: string; companyId: string; allCourses: boolean }) {
  const where: Prisma.CourseWhereInput = plan.allCourses
    ? { companyId: plan.companyId, status: "PUBLISHED", isTemplate: false }
    : { status: "PUBLISHED", subscriptionPlans: { some: { planId: plan.id } } };
  return (await tx.course.findMany({ where, select: { id: true } })).map((c) => c.id);
}

/** Matricula nos cursos do plano até o fim do período pago (+ tolerância), sem mexer em matrículas de outra origem que estejam valendo. */
export async function syncAccess(tx: Tx, subscriptionId: string) {
  const sub = await tx.subscription.findUniqueOrThrow({ where: { id: subscriptionId }, include: { plan: true } });
  if (!sub.currentPeriodEnd) return;
  const until = withGrace(sub.currentPeriodEnd);
  const now = new Date();
  if (until <= now) return;
  for (const courseId of await planCourseIds(tx, sub.plan)) {
    const e = await tx.enrollment.findUnique({ where: currentKey(sub.userId, courseId) });
    if (!e) {
      await tx.enrollment.create({ data: { companyId: sub.companyId, userId: sub.userId, courseId, source: "SUBSCRIPTION", subscriptionId: sub.id, expiresAt: until } });
    } else if (e.source === "SUBSCRIPTION") {
      if (!e.expiresAt || e.expiresAt < until || e.status === "CANCELLED" || e.status === "EXPIRED") {
        await tx.enrollment.update({ where: { id: e.id }, data: { expiresAt: e.expiresAt && e.expiresAt > until ? e.expiresAt : until, subscriptionId: sub.id, ...(e.status === "CANCELLED" || e.status === "EXPIRED" ? { status: reopenedStatus(e), cancelledAt: null } : {}) } });
      }
    } else if (e.status === "CANCELLED" || e.status === "EXPIRED" || (e.expiresAt && e.expiresAt < until)) {
      // Matrícula de outra origem que acabaria antes da assinatura: passa a valer pela assinatura.
      await tx.enrollment.update({ where: { id: e.id }, data: { status: reopenedStatus(e), source: "SUBSCRIPTION", subscriptionId: sub.id, expiresAt: until, cancelledAt: null } });
    }
  }
}

/** Depois de mudar os cursos de um plano, ou de publicar um curso, atualiza quem assina. */
export async function syncPlan(planId: string) {
  const subs = await db.subscription.findMany({ where: { planId, status: { in: ["ACTIVE", "CANCELLED", "PAUSED"] }, currentPeriodEnd: { gt: new Date(Date.now() - GRACE_DAYS * 86400_000) } }, select: { id: true } });
  for (const s of subs) await db.$transaction((tx) => syncAccess(tx, s.id));
}

/** Ao publicar um curso: atualiza os clubes (todos os cursos) e os planos que já incluem esse curso. */
export async function syncPlansForCourse(companyId: string, courseId: string) {
  const plans = await db.subscriptionPlan.findMany({ where: { companyId, OR: [{ allCourses: true }, { courses: { some: { courseId } } }] }, select: { id: true } });
  for (const p of plans) await syncPlan(p.id);
}

export async function syncCompanyClubs(companyId: string) {
  const plans = await db.subscriptionPlan.findMany({ where: { companyId, allCourses: true }, select: { id: true } });
  for (const p of plans) await syncPlan(p.id);
}
