import { createHmac } from "node:crypto";
import { z } from "zod";
import { Prisma, type AutomationRule, type AutomationTrigger } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { sendMail } from "@/lib/mail";
import { safeEqual } from "@/lib/crypto";
import { invalid, notFound } from "@/lib/errors";
import { assertCan, type AuthContext } from "@/lib/rbac/context";
import { log } from "@/lib/log";
import { notify } from "@/server/notifications";
import { companyBaseUrl } from "@/server/tenant";

/**
 * Automações: "quando acontecer X (compra aprovada, pedido não pago, matrícula, conclusão, aluno parado,
 * assinatura cancelada), depois de Y horas, mande este e-mail e/ou aviso no aplicativo".
 * O worker varre os fatos a cada poucos minutos; cada regra dispara no máximo uma vez por fato e pessoa.
 * Só contam fatos a partir da ativação da regra (exceto "aluno parado", que vale para quem já está parado).
 * Toda mensagem traz o link para a pessoa deixar de receber as mensagens automáticas da escola.
 */

export const TRIGGERS: Record<AutomationTrigger, { label: string; hint: string; course: boolean }> = {
  ORDER_PAID: { label: "Compra aprovada", hint: "Boas-vindas, primeiros passos, pedido de avaliação.", course: true },
  ORDER_PENDING: { label: "Pedido não pago (carrinho abandonado)", hint: "Lembrete para concluir o Pix, boleto ou cartão.", course: true },
  ENROLLED: { label: "Matrícula em curso", hint: "Boas-vindas ao curso, qualquer que seja a origem da matrícula.", course: true },
  COURSE_COMPLETED: { label: "Curso concluído", hint: "Parabéns, certificado e oferta do próximo curso.", course: true },
  INACTIVE: { label: "Aluno parado", hint: "Quem não entra no curso há X dias e ainda não concluiu.", course: true },
  SUBSCRIPTION_CANCELLED: { label: "Assinatura cancelada", hint: "Tentar reconquistar quem cancelou o plano.", course: false },
};

const BATCH = 200;
const MAX_DELAY_HOURS = 24 * 90;

const ruleSchema = z.object({
  name: z.string().trim().min(3, "Dê um nome à automação.").max(80),
  trigger: z.enum(Object.keys(TRIGGERS) as [AutomationTrigger, ...AutomationTrigger[]]),
  courseId: z.string().trim().optional().or(z.literal("")),
  delayHours: z.coerce.number().int().min(0).max(MAX_DELAY_HOURS).default(0),
  inactiveDays: z.coerce.number().int().min(1).max(365).optional().or(z.literal("").transform(() => undefined)),
  sendEmail: z.preprocess((v) => v === "1" || v === "on" || v === true, z.boolean()),
  sendNotification: z.preprocess((v) => v === "1" || v === "on" || v === true, z.boolean()),
  subject: z.string().trim().min(3, "Escreva o assunto.").max(120),
  message: z.string().trim().min(10, "Escreva a mensagem.").max(4000),
});

// ───────────────────────────────────────────── gestão das regras

export async function listRules(ctx: AuthContext) {
  assertCan(ctx, "automations.manage");
  const companyId = ctx.companyId!;
  const rules = await db.automationRule.findMany({ where: { companyId }, orderBy: { createdAt: "asc" } });
  const since = new Date(Date.now() - 30 * 86400_000);
  const counts = await db.automationRun.groupBy({ by: ["ruleId"], where: { companyId, status: "SENT", createdAt: { gte: since } }, _count: { _all: true } });
  const sent = new Map(counts.map((c) => [c.ruleId, c._count._all]));
  const courseIds = [...new Set(rules.map((r) => r.courseId).filter((x): x is string => !!x))];
  const titles = new Map((await db.course.findMany({ where: { id: { in: courseIds } }, select: { id: true, title: true } })).map((c) => [c.id, c.title]));
  return rules.map((r) => ({ ...r, sent30d: sent.get(r.id) ?? 0, courseTitle: r.courseId ? titles.get(r.courseId) ?? "Curso removido" : null }));
}

export async function saveRule(ctx: AuthContext, id: string | null, input: unknown) {
  assertCan(ctx, "automations.manage");
  const companyId = ctx.companyId!;
  const d = ruleSchema.parse(input);
  if (!d.sendEmail && !d.sendNotification) throw invalid("Escolha e-mail, aviso no aplicativo ou os dois.");
  if (d.trigger === "INACTIVE" && !d.inactiveDays) throw invalid("Informe depois de quantos dias parado a mensagem vai.");
  const courseId = TRIGGERS[d.trigger].course && d.courseId ? d.courseId : null;
  if (courseId && !(await db.course.findFirst({ where: { id: courseId, companyId }, select: { id: true } }))) throw notFound("Curso não encontrado.");
  const data = {
    name: d.name, trigger: d.trigger, courseId, delayHours: d.trigger === "INACTIVE" ? 0 : d.delayHours,
    inactiveDays: d.trigger === "INACTIVE" ? d.inactiveDays! : null, sendEmail: d.sendEmail, sendNotification: d.sendNotification,
    subject: d.subject, message: d.message,
  };
  const rule = id
    ? await db.automationRule.update({ where: { id: (await db.automationRule.findFirstOrThrow({ where: { id, companyId }, select: { id: true } })).id }, data })
    : await db.automationRule.create({ data: { ...data, companyId } });
  await audit({ action: id ? "automation.updated" : "automation.created", companyId, actorUserId: ctx.userId, entityType: "automation_rule", entityId: rule.id, metadata: { trigger: d.trigger }, ip: ctx.ip, userAgent: ctx.userAgent });
  return rule;
}

export async function setRuleActive(ctx: AuthContext, id: string, active: boolean) {
  assertCan(ctx, "automations.manage");
  const rule = await db.automationRule.findFirst({ where: { id, companyId: ctx.companyId! } });
  if (!rule) throw notFound();
  // Ao religar, só contam os fatos de agora em diante (não dispara o que aconteceu enquanto estava desligada).
  await db.automationRule.update({ where: { id }, data: { active, ...(active && !rule.active ? { activeSince: new Date() } : {}) } });
  await audit({ action: active ? "automation.activated" : "automation.paused", companyId: rule.companyId, actorUserId: ctx.userId, entityType: "automation_rule", entityId: id, ip: ctx.ip, userAgent: ctx.userAgent });
}

export async function deleteRule(ctx: AuthContext, id: string) {
  assertCan(ctx, "automations.manage");
  const r = await db.automationRule.deleteMany({ where: { id, companyId: ctx.companyId! } });
  if (!r.count) throw notFound();
  await audit({ action: "automation.deleted", companyId: ctx.companyId!, actorUserId: ctx.userId, entityType: "automation_rule", entityId: id, ip: ctx.ip, userAgent: ctx.userAgent });
}

// ───────────────────────────────────────────── descadastro (LGPD)

function optOutKey() {
  const raw = process.env.APP_ENCRYPTION_KEY;
  if (!raw) throw new Error("APP_ENCRYPTION_KEY não configurada.");
  return createHmac("sha256", Buffer.from(raw, "base64")).update("automation-optout-v1").digest();
}
const optOutSig = (companyId: string, userId: string) => createHmac("sha256", optOutKey()).update(`${companyId}|${userId}`).digest("base64url");
export const optOutPath = (companyId: string, userId: string) => `/descadastrar?c=${encodeURIComponent(companyId)}&u=${encodeURIComponent(userId)}&s=${optOutSig(companyId, userId)}`;
export function verifyOptOut(companyId: string, userId: string, sig: string) {
  return !!companyId && !!userId && !!sig && safeEqual(optOutSig(companyId, userId), sig);
}
export async function optOut(companyId: string, userId: string, sig: string) {
  if (!verifyOptOut(companyId, userId, sig)) throw invalid("Link inválido.");
  await db.automationOptOut.upsert({ where: { companyId_userId: { companyId, userId } }, create: { companyId, userId }, update: {} });
  await audit({ action: "automation.opt_out", companyId, actorUserId: userId, entityType: "user", entityId: userId });
}

// ───────────────────────────────────────────── disparo (worker)

type Candidate = { userId: string; refKey: string; email: string; name: string; courseTitle: string | null; path: string };

function candidatesSql(rule: AutomationRule, now: Date): Prisma.Sql {
  const due = new Date(now.getTime() - rule.delayHours * 3600_000);
  const c = rule.companyId;
  const notDone = (refKey: Prisma.Sql) => Prisma.sql`NOT EXISTS (SELECT 1 FROM "AutomationRun" r WHERE r."ruleId" = ${rule.id} AND r."refKey" = ${refKey})`;
  const notOut = (userCol: Prisma.Sql) => Prisma.sql`NOT EXISTS (SELECT 1 FROM "AutomationOptOut" x WHERE x."companyId" = ${c} AND x."userId" = ${userCol})`;
  const userOk = Prisma.sql`u.status IN ('ACTIVE', 'PENDING')`;
  switch (rule.trigger) {
    case "ORDER_PAID":
    case "ORDER_PENDING": {
      const paid = rule.trigger === "ORDER_PAID";
      const at = paid ? Prisma.sql`o."paidAt"` : Prisma.sql`o."createdAt"`;
      const key = Prisma.sql`${Prisma.raw(paid ? "'paid:'" : "'pending:'")} || o.id`;
      const course = rule.courseId ? Prisma.sql`AND EXISTS (SELECT 1 FROM "OrderItem" i WHERE i."orderId" = o.id AND ${rule.courseId} = ANY(i."courseIds"))` : Prisma.empty;
      const state = paid
        ? Prisma.sql`o.status = 'PAID'`
        // Ainda não pago e a pessoa não comprou depois por outro pedido.
        : Prisma.sql`o.status IN ('PENDING', 'EXPIRED', 'FAILED') AND o."totalCents" > 0 AND NOT EXISTS (SELECT 1 FROM "Order" p WHERE p."companyId" = o."companyId" AND p."userId" = o."userId" AND p.status = 'PAID' AND p."createdAt" >= o."createdAt")`;
      return Prisma.sql`
        SELECT o."userId", ${key} AS "refKey", u.email, u.name,
               (SELECT string_agg(i.title, ', ') FROM "OrderItem" i WHERE i."orderId" = o.id) AS "courseTitle",
               '/pedidos/' || o.id AS path
        FROM "Order" o JOIN "User" u ON u.id = o."userId"
        WHERE o."companyId" = ${c} AND ${state} AND ${at} >= ${rule.activeSince} AND ${at} <= ${due} AND ${userOk} ${course}
          AND ${notDone(key)} AND ${notOut(Prisma.sql`o."userId"`)}
        ORDER BY ${at} ASC LIMIT ${BATCH}`;
    }
    case "ENROLLED":
    case "COURSE_COMPLETED": {
      const done = rule.trigger === "COURSE_COMPLETED";
      const at = done ? Prisma.sql`e."completedAt"` : Prisma.sql`e."enrolledAt"`;
            // Inclui o momento do fato: rematrícula (mesma matrícula reaberta) conta como novo acontecimento.
      const key = Prisma.sql`${Prisma.raw(done ? "'completed:'" : "'enrolled:'")} || e.id || ':' || floor(extract(epoch from ${at}))::bigint::text`;
      const state = done ? Prisma.sql`e."completedAt" IS NOT NULL` : Prisma.sql`e.status IN ('ACTIVE', 'COMPLETED')`;
      const course = rule.courseId ? Prisma.sql`AND e."courseId" = ${rule.courseId}` : Prisma.empty;
      return Prisma.sql`
        SELECT e."userId", ${key} AS "refKey", u.email, u.name, k.title AS "courseTitle",
               ${done ? Prisma.sql`'/certificados'` : Prisma.sql`'/aprender/' || e."courseId"`} AS path
        FROM "Enrollment" e JOIN "User" u ON u.id = e."userId" JOIN "Course" k ON k.id = e."courseId"
        WHERE e."companyId" = ${c} AND ${state} AND ${at} >= ${rule.activeSince} AND ${at} <= ${due} AND ${userOk} ${course}
          AND ${notDone(key)} AND ${notOut(Prisma.sql`e."userId"`)}
        ORDER BY ${at} ASC LIMIT ${BATCH}`;
    }
    case "INACTIVE": {
      const last = Prisma.sql`COALESCE(e."lastAccessAt", e."enrolledAt")`;
      // Uma vez por período parado: se a pessoa voltar e parar de novo, recebe de novo.
      const key = Prisma.sql`'inactive:' || e.id || ':' || floor(extract(epoch from ${last}))::bigint::text`;
      const limit = new Date(now.getTime() - (rule.inactiveDays ?? 7) * 86400_000);
      const course = rule.courseId ? Prisma.sql`AND e."courseId" = ${rule.courseId}` : Prisma.empty;
      return Prisma.sql`
        SELECT e."userId", ${key} AS "refKey", u.email, u.name, k.title AS "courseTitle", '/aprender/' || e."courseId" AS path
        FROM "Enrollment" e JOIN "User" u ON u.id = e."userId" JOIN "Course" k ON k.id = e."courseId"
        WHERE e."companyId" = ${c} AND e.status = 'ACTIVE' AND e."progressPercent" < 100 AND (e."expiresAt" IS NULL OR e."expiresAt" > ${now})
          AND ${last} <= ${limit} AND ${userOk} ${course}
          AND ${notDone(key)} AND ${notOut(Prisma.sql`e."userId"`)}
        ORDER BY ${last} ASC LIMIT ${BATCH}`;
    }
    case "SUBSCRIPTION_CANCELLED": {
      const key = Prisma.sql`'subcancel:' || s.id`;
      return Prisma.sql`
        SELECT s."userId", ${key} AS "refKey", u.email, u.name, pl.name AS "courseTitle", '/assinaturas' AS path
        FROM "Subscription" s JOIN "User" u ON u.id = s."userId" JOIN "SubscriptionPlan" pl ON pl.id = s."planId"
        WHERE s."companyId" = ${c} AND s.status = 'CANCELLED' AND s."cancelledAt" >= ${rule.activeSince} AND s."cancelledAt" <= ${due} AND ${userOk}
          AND ${notDone(key)} AND ${notOut(Prisma.sql`s."userId"`)}
        ORDER BY s."cancelledAt" ASC LIMIT ${BATCH}`;
    }
  }
}

export function render(template: string, v: { nome: string; curso: string; link: string; escola: string }) {
  return template.replace(/\{(nome|curso|link|escola)\}/gi, (_, k: string) => v[k.toLowerCase() as keyof typeof v]);
}

async function deliver(rule: AutomationRule, school: string, baseUrl: string, c: Candidate) {
  // Reserva o disparo antes de enviar: se dois workers rodarem juntos, só um envia.
  try {
    await db.automationRun.create({ data: { ruleId: rule.id, companyId: rule.companyId, userId: c.userId, refKey: c.refKey, status: "SENT" } });
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") return false;
    throw e;
  }
  const vars = { nome: c.name.split(/\s+/)[0] || c.name, curso: c.courseTitle ?? "", link: `${baseUrl}${c.path}`, escola: school };
  try {
    if (rule.sendEmail) {
      const text = `${render(rule.message, vars)}\n\n—\n${school}\nPara não receber mais estas mensagens automáticas: ${baseUrl}${optOutPath(rule.companyId, c.userId)}\n`;
      await sendMail({ to: c.email, subject: render(rule.subject, vars), text });
    }
    if (rule.sendNotification) {
      const body = render(rule.message, { ...vars, link: "" }).replace(/\s+/g, " ").trim();
      await notify(db, rule.companyId, [c.userId], { kind: "automation", title: render(rule.subject, vars), body, url: c.path });
    }
    return true;
  } catch (e) {
    await db.automationRun.updateMany({ where: { ruleId: rule.id, refKey: c.refKey }, data: { status: "FAILED" } });
    log("error", "automation.failed", { rule: rule.id, err: String(e) });
    return false;
  }
}

/** Roda todas as regras ativas (worker). Devolve quantas mensagens saíram. */
export async function runAutomations(now = new Date(), companyId?: string) {
  const rules = await db.automationRule.findMany({ where: { active: true, ...(companyId ? { companyId } : {}), company: { status: "ACTIVE" } }, include: { company: { select: { name: true, slug: true, customDomain: true, branding: { select: { displayName: true } } } } } });
  let sent = 0;
  for (const { company, ...rule } of rules) {
    const school = company.branding?.displayName ?? company.name;
    // Links pelo endereço da própria escola (domínio ou subdomínio): as páginas públicas identificam a escola pelo endereço.
    const baseUrl = companyBaseUrl(company);
    const rows = await db.$queryRaw<Candidate[]>(candidatesSql(rule, now));
    for (const c of rows) if (await deliver(rule, school, baseUrl, c)) sent++;
  }
  return sent;
}
