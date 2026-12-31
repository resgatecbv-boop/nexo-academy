import { accessEnded, CURRENT, currentKey, isFinished, openNewEdition } from "@/server/enrollments";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { ExternalProvider, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { notify } from "@/server/notifications";
import { decrypt, encrypt, randomToken } from "@/lib/crypto";
import { AppError } from "@/lib/errors";
import { issueToken } from "@/lib/auth/tokens";
import { appUrl, sendMail } from "@/lib/mail";
import { log } from "@/lib/log";
import { assertCan, type AuthContext } from "@/lib/rbac/context";
import { assertLimit } from "@/server/saas/limits";

/**
 * Vendas feitas na Hotmart, Kiwify ou Eduzz liberam os cursos aqui.
 * Cada plataforma avisa por webhook em /api/integracoes/<plataforma>/<chave>; a origem é conferida com o
 * token/assinatura daquela plataforma. Compra aprovada cria a conta (se preciso) e matricula; reembolso,
 * chargeback ou cancelamento encerra só as matrículas que esta venda liberou.
 */

export const PROVIDERS = ["HOTMART", "KIWIFY", "EDUZZ"] as const;
export const PROVIDER_LABEL: Record<ExternalProvider, string> = { HOTMART: "Hotmart", KIWIFY: "Kiwify", EDUZZ: "Eduzz" };
export const PROVIDER_SLUG: Record<ExternalProvider, string> = { HOTMART: "hotmart", KIWIFY: "kiwify", EDUZZ: "eduzz" };

export type NormalizedEvent = {
  kind: "approved" | "revoked" | "ignored";
  event: string;
  transactionId: string;
  productIds: string[];
  email: string;
  name: string | null;
};

// ───────────────────────────────────────────── conferência da origem

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Confere o token (Hotmart) ou a assinatura HMAC do corpo (Kiwify: SHA-1 em ?signature; Eduzz: SHA-256 em x-signature). */
export function verifySignature(provider: ExternalProvider, secret: string, req: { url: string; headers: Headers; body: string }): boolean {
  if (!secret) return false;
  if (provider === "HOTMART") {
    const token = req.headers.get("x-hotmart-hottok") ?? "";
    return !!token && safeEqual(token, secret);
  }
  if (provider === "KIWIFY") {
    const sig = new URL(req.url).searchParams.get("signature") ?? "";
    return !!sig && safeEqual(sig.toLowerCase(), createHmac("sha1", secret).update(req.body).digest("hex"));
  }
  const sig = req.headers.get("x-signature") ?? "";
  if (!sig) return false;
  const mac = createHmac("sha256", secret).update(req.body).digest();
  return safeEqual(sig.toLowerCase(), mac.toString("hex")) || safeEqual(sig, mac.toString("base64"));
}

// ───────────────────────────────────────────── leitura dos avisos de cada plataforma

const str = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v).trim() : "");
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

export function normalize(provider: ExternalProvider, payload: Any): NormalizedEvent {
  const ignored = (event: string): NormalizedEvent => ({ kind: "ignored", event, transactionId: "", productIds: [], email: "", name: null });
  if (!payload || typeof payload !== "object") return ignored("inválido");

  if (provider === "HOTMART") {
    const event = str(payload.event).toUpperCase();
    const d = payload.data ?? {};
    const kind = ["PURCHASE_APPROVED", "PURCHASE_COMPLETE"].includes(event) ? "approved"
      : ["PURCHASE_REFUNDED", "PURCHASE_CHARGEBACK", "PURCHASE_CANCELED", "PURCHASE_PROTEST"].includes(event) ? "revoked" : "ignored";
    if (kind === "ignored") return ignored(event || "desconhecido");
    return { kind, event, transactionId: str(d.purchase?.transaction), productIds: [str(d.product?.id)].filter(Boolean), email: str(d.buyer?.email).toLowerCase(), name: str(d.buyer?.name) || null };
  }

  if (provider === "KIWIFY") {
    const event = (str(payload.webhook_event_type) || str(payload.order_status)).toLowerCase();
    const status = str(payload.order_status).toLowerCase();
    const kind = status === "paid" || event === "order_approved" ? "approved"
      : ["refunded", "chargedback", "chargeback"].includes(status) || ["order_refunded", "chargeback"].includes(event) ? "revoked" : "ignored";
    if (kind === "ignored") return ignored(event || "desconhecido");
    const c = payload.Customer ?? payload.customer ?? {};
    const p = payload.Product ?? payload.product ?? {};
    return { kind, event, transactionId: str(payload.order_id), productIds: [str(p.product_id ?? p.id)].filter(Boolean), email: str(c.email).toLowerCase(), name: str(c.full_name ?? c.name) || null };
  }

  const event = str(payload.event).toLowerCase();
  const d = payload.data ?? {};
  const kind = event === "myeduzz.invoice_paid" ? "approved"
    : ["myeduzz.invoice_refunded", "myeduzz.invoice_chargeback", "myeduzz.invoice_canceled", "myeduzz.invoice_cancelled"].includes(event) ? "revoked" : "ignored";
  if (kind === "ignored") return ignored(event || "desconhecido");
  const items: Any[] = Array.isArray(d.items) ? d.items : [];
  const productIds = [...new Set(items.map((i) => str(i?.productId ?? i?.product?.id)).filter(Boolean))];
  return { kind, event, transactionId: str(d.id), productIds, email: str(d.buyer?.email).toLowerCase(), name: str(d.buyer?.name) || null };
}

// ───────────────────────────────────────────── recebimento

type Incoming = { url: string; headers: Headers; body: string };

export async function handleExternalWebhook(providerSlug: string, webhookKey: string, req: Incoming): Promise<{ status: number; message: string }> {
  const provider = (Object.keys(PROVIDER_SLUG) as ExternalProvider[]).find((p) => PROVIDER_SLUG[p] === providerSlug);
  if (!provider || !webhookKey || webhookKey.length > 100) return { status: 404, message: "Integração não encontrada." };
  const integ = await db.externalIntegration.findUnique({ where: { webhookKey }, select: { id: true, companyId: true, provider: true, active: true, secret: true } });
  if (!integ || integ.provider !== provider) return { status: 404, message: "Integração não encontrada." };
  let secret: string;
  try { secret = decrypt(integ.secret); } catch { return { status: 503, message: "Chave da integração ilegível; salve o token de novo." }; }
  if (!verifySignature(provider, secret, req)) return { status: 401, message: "Assinatura inválida." };
  if (!integ.active) return { status: 200, message: "Integração pausada." };

  let payload: unknown;
  try { payload = JSON.parse(req.body); } catch { return { status: 400, message: "JSON inválido." }; }
  const ev = normalize(provider, payload);
  if (ev.kind === "ignored") return { status: 200, message: `Evento ignorado: ${ev.event}.` };
  if (!ev.transactionId || !ev.productIds.length) return { status: 200, message: "Evento sem transação ou produto." };
  if (ev.kind === "approved" && !z.email().safeParse(ev.email).success) return { status: 200, message: "Compra sem e-mail válido do comprador." };

  const maps = await db.externalProductMap.findMany({ where: { integrationId: integ.id, externalProductId: { in: ev.productIds } }, select: { externalProductId: true, courseId: true } });
  const results: string[] = [];
  for (const productId of ev.productIds) {
    if (ev.kind === "revoked") {
      // Reembolso usa o que a venda registrou, mesmo que o vínculo do produto tenha mudado depois.
      results.push(await revoke(integ.companyId, provider, ev, productId));
      continue;
    }
    const courseIds = maps.filter((m) => m.externalProductId === productId).map((m) => m.courseId);
    if (!courseIds.length) { results.push(`produto ${productId} sem curso vinculado`); continue; }
    results.push(await approve(integ.companyId, provider, ev, productId, courseIds));
  }
  return { status: 200, message: results.join("; ") };
}

/** Avisos da mesma venda (e do mesmo comprador) são processados um de cada vez. */
async function lockSale(tx: Prisma.TransactionClient, companyId: string, provider: ExternalProvider, transactionId: string, productId: string, email?: string) {
  await tx.$queryRaw`SELECT 1::int AS locked FROM pg_advisory_xact_lock(hashtextextended(${`ext-sale:${companyId}:${provider}:${transactionId}:${productId}`}, 0))`;
  if (email) await tx.$queryRaw`SELECT 1::int AS locked FROM pg_advisory_xact_lock(hashtextextended(${`ext-buyer:${email}`}, 0))`;
}

const saleKey = (companyId: string, provider: ExternalProvider, transactionId: string, externalProductId: string) =>
  ({ companyId_provider_transactionId_externalProductId: { companyId, provider, transactionId, externalProductId } });

async function approve(companyId: string, provider: ExternalProvider, ev: NormalizedEvent, productId: string, courseIds: string[]): Promise<string> {
  const key = saleKey(companyId, provider, ev.transactionId, productId);
  let invite: { userId: string; needsPassword: boolean; newMember: boolean } | string;
  try {
    invite = await db.$transaction(async (tx) => {
      await lockSale(tx, companyId, provider, ev.transactionId, productId, ev.email);
      const prev = await tx.externalSale.findUnique({ where: key });
      if (prev?.status === "APPROVED") return "já liberado";
      if (prev?.status === "REVOKED") return "venda já reembolsada; acesso não reaberto";
      const courses = await tx.course.findMany({ where: { id: { in: courseIds }, companyId }, select: { id: true, accessDays: true } });
      const student = await tx.role.findFirstOrThrow({ where: { companyId: null, key: "student" } });
      let user = await tx.user.findUnique({ where: { email: ev.email }, select: { id: true, passwordHash: true } });
      if (!user) user = await tx.user.create({ data: { email: ev.email, name: ev.name || ev.email.split("@")[0], status: "PENDING" }, select: { id: true, passwordHash: true } });
      const member = await tx.membership.findUnique({ where: { userId_companyId: { userId: user.id, companyId } } });
      if (!member) {
        await assertLimit(companyId, "students", 1, tx);
        await tx.membership.create({ data: { userId: user.id, companyId, roleId: student.id } });
      }
      const granted: string[] = [];
      const t = new Date();
      for (const c of courses) {
        const expiresAt = c.accessDays ? new Date(t.getTime() + c.accessDays * 86400_000) : null;
        const e = await tx.enrollment.findUnique({ where: currentKey(user.id, c.id) });
        if (!e) {
          await tx.enrollment.create({ data: { companyId, userId: user.id, courseId: c.id, source: "EXTERNAL", expiresAt } });
          granted.push(c.id);
        } else if (isFinished(e) && accessEnded(e, t)) {
          // Concluiu, perdeu o acesso e comprou de novo: nova edição, com novo certificado.
          await openNewEdition(tx, e, { source: "EXTERNAL", expiresAt });
          granted.push(c.id);
        } else if (e.status === "CANCELLED" || e.status === "EXPIRED" || (e.expiresAt && e.expiresAt <= t)) {
          // Nova compra depois do fim do acesso: reabre com novo prazo.
          await tx.enrollment.update({ where: { id: e.id }, data: { status: "ACTIVE", source: "EXTERNAL", expiresAt, cancelledAt: null } });
          granted.push(c.id);
        } else if (e.source === "EXTERNAL") {
          // Já liberado por outra venda externa: esta venda também sustenta o acesso e pode estender o prazo.
          const later = e.expiresAt && (!expiresAt || expiresAt > e.expiresAt);
          if (later) await tx.enrollment.update({ where: { id: e.id }, data: { expiresAt } });
          granted.push(c.id);
        }
      }
      const data = { email: ev.email, name: ev.name, userId: user.id, status: "APPROVED" as const, courseIds: granted, error: null, lastEvent: ev.event };
      await tx.externalSale.upsert({ where: key, create: { companyId, provider, transactionId: ev.transactionId, externalProductId: productId, ...data }, update: data });
      if (granted.length) await notify(tx, companyId, [user.id], { kind: "order", title: "Acesso liberado", body: "Sua compra foi aprovada e os cursos já estão na sua área de aluno.", url: "/aprender" });
      await audit({ action: "external_sale.approved", companyId, entityType: "external_sale", entityId: ev.transactionId, metadata: { provider, productId, courses: granted } }, tx);
      return { userId: user.id, needsPassword: !user.passwordHash, newMember: !member };
    });
  } catch (e) {
    const error = e instanceof AppError ? e.message : "Falha ao liberar o acesso.";
    if (!(e instanceof AppError)) log("error", "external_sale.failed", { provider, err: String(e) });
    // Registra a falha sem sobrescrever uma venda que outro aviso já concluiu.
    await db.$transaction(async (tx) => {
      await lockSale(tx, companyId, provider, ev.transactionId, productId);
      const cur = await tx.externalSale.findUnique({ where: key, select: { status: true } });
      if (cur && cur.status !== "FAILED") return;
      const data = { email: ev.email, name: ev.name, status: "FAILED" as const, error, lastEvent: ev.event };
      await tx.externalSale.upsert({ where: key, create: { companyId, provider, transactionId: ev.transactionId, externalProductId: productId, ...data }, update: data });
    });
    return `falhou: ${error}`;
  }
  if (typeof invite === "string") return invite;

  await notifyBuyer(companyId, provider, ev, invite).catch((e) => log("error", "external_sale.mail_failed", { err: String(e) }));
  return "liberado";
}

async function notifyBuyer(companyId: string, provider: ExternalProvider, ev: NormalizedEvent, who: { userId: string; needsPassword: boolean }) {
  const company = await db.company.findUniqueOrThrow({ where: { id: companyId }, select: { name: true } });
  const hello = `Olá${ev.name ? `, ${ev.name}` : ""}.\n\nSua compra pela ${PROVIDER_LABEL[provider]} foi confirmada e o acesso aos cursos de ${company.name} já está liberado.`;
  if (who.needsPassword) {
    const token = await issueToken(who.userId, "INVITE");
    await sendMail({ to: ev.email, subject: `Seu acesso a ${company.name}`, text: `${hello}\n\nCrie sua senha para entrar:\n${appUrl(`/definir-senha/${token}`)}\n\nO link vale por 7 dias.` });
  } else {
    await sendMail({ to: ev.email, subject: `Seu acesso a ${company.name}`, text: `${hello}\n\nEntre em ${appUrl("/entrar")} com seu e-mail e senha.` });
  }
}

async function revoke(companyId: string, provider: ExternalProvider, ev: NormalizedEvent, productId: string): Promise<string> {
  const key = saleKey(companyId, provider, ev.transactionId, productId);
  return db.$transaction(async (tx) => {
    await lockSale(tx, companyId, provider, ev.transactionId, productId);
    const sale = await tx.externalSale.findUnique({ where: key });
    if (sale?.status === "REVOKED") return "já encerrado";
    if (!sale) {
      // Reembolso antes da aprovação (ou de compra que nunca chegou): registra para não liberar depois.
      await tx.externalSale.create({ data: { companyId, provider, transactionId: ev.transactionId, externalProductId: productId, email: ev.email || "-", name: ev.name, status: "REVOKED", lastEvent: ev.event } });
      return "registrado sem acesso";
    }
    let cancelled: string[] = [];
    if (sale.status === "APPROVED" && sale.userId && sale.courseIds.length) {
      // Mantém o curso se outra venda externa aprovada também o liberou para a mesma pessoa.
      const others = await tx.externalSale.findMany({ where: { companyId, userId: sale.userId, status: "APPROVED", id: { not: sale.id } }, select: { courseIds: true } });
      const keep = new Set(others.flatMap((o) => o.courseIds));
      cancelled = sale.courseIds.filter((c) => !keep.has(c));
      await tx.enrollment.updateMany({ where: { userId: sale.userId, ...CURRENT, courseId: { in: cancelled }, source: "EXTERNAL", status: { in: ["ACTIVE", "COMPLETED"] } }, data: { status: "CANCELLED", cancelledAt: new Date() } });
    }
    await tx.externalSale.update({ where: { id: sale.id }, data: { status: "REVOKED", lastEvent: ev.event } });
    await audit({ action: "external_sale.revoked", companyId, entityType: "external_sale", entityId: ev.transactionId, metadata: { provider, productId, event: ev.event, courses: cancelled } }, tx);
    return "acesso encerrado";
  });
}

// ───────────────────────────────────────────── painel

export function webhookUrl(provider: ExternalProvider, webhookKey: string) {
  return appUrl(`/api/integracoes/${PROVIDER_SLUG[provider]}/${webhookKey}`);
}

export async function listIntegrations(ctx: AuthContext) {
  assertCan(ctx, "company.settings");
  const companyId = ctx.companyId!;
  const [rows, courses, sales] = await Promise.all([
    db.externalIntegration.findMany({ where: { companyId }, select: { id: true, provider: true, webhookKey: true, active: true, products: { select: { id: true, externalProductId: true, course: { select: { id: true, title: true } } }, orderBy: { createdAt: "asc" } } } }),
    db.course.findMany({ where: { companyId, isTemplate: false, status: { not: "ARCHIVED" } }, select: { id: true, title: true }, orderBy: { title: "asc" } }),
    db.externalSale.findMany({ where: { companyId }, orderBy: { updatedAt: "desc" }, take: 30, select: { id: true, provider: true, transactionId: true, externalProductId: true, email: true, status: true, error: true, lastEvent: true, updatedAt: true } }),
  ]);
  const integrations = PROVIDERS.map((provider) => {
    const r = rows.find((x) => x.provider === provider);
    return { provider, label: PROVIDER_LABEL[provider], connected: !!r, active: r?.active ?? false, url: r ? webhookUrl(provider, r.webhookKey) : null, products: r?.products ?? [] };
  });
  return { integrations, courses, sales };
}

const providerSchema = z.enum(PROVIDERS);

export async function saveIntegration(ctx: AuthContext, input: unknown) {
  assertCan(ctx, "company.settings");
  const companyId = ctx.companyId!;
  const d = z.object({ provider: providerSchema, secret: z.string().trim().min(8, "Cole o token/chave secreta da plataforma.").max(300), active: z.string().optional() }).parse(input);
  const active = d.active !== "0";
  await db.externalIntegration.upsert({
    where: { companyId_provider: { companyId, provider: d.provider } },
    create: { companyId, provider: d.provider, secret: encrypt(d.secret), webhookKey: randomToken(24), active },
    update: { secret: encrypt(d.secret), active },
  });
  await audit({ action: "integration.saved", companyId, actorUserId: ctx.userId, entityType: "integration", entityId: d.provider, metadata: { active }, ip: ctx.ip, userAgent: ctx.userAgent });
}

export async function setIntegrationActive(ctx: AuthContext, provider: string, active: boolean) {
  assertCan(ctx, "company.settings");
  const p = providerSchema.parse(provider);
  await db.externalIntegration.update({ where: { companyId_provider: { companyId: ctx.companyId!, provider: p } }, data: { active } });
  await audit({ action: active ? "integration.resumed" : "integration.paused", companyId: ctx.companyId, actorUserId: ctx.userId, entityType: "integration", entityId: p, ip: ctx.ip, userAgent: ctx.userAgent });
}

export async function removeIntegration(ctx: AuthContext, provider: string) {
  assertCan(ctx, "company.settings");
  const p = providerSchema.parse(provider);
  await db.externalIntegration.deleteMany({ where: { companyId: ctx.companyId!, provider: p } });
  await audit({ action: "integration.removed", companyId: ctx.companyId, actorUserId: ctx.userId, entityType: "integration", entityId: p, ip: ctx.ip, userAgent: ctx.userAgent });
}

export async function addProductMap(ctx: AuthContext, input: unknown) {
  assertCan(ctx, "company.settings");
  const companyId = ctx.companyId!;
  const d = z.object({
    provider: providerSchema,
    externalProductId: z.string().trim().min(1, "Informe o ID do produto na plataforma.").max(100).regex(/^[A-Za-z0-9_-]+$/, "Use o ID do produto como aparece na plataforma (letras, números, - ou _)."),
    courseId: z.string().min(1, "Escolha o curso."),
  }).parse(input);
  const integ = await db.externalIntegration.findUnique({ where: { companyId_provider: { companyId, provider: d.provider } }, select: { id: true } });
  if (!integ) throw new AppError("INVALID", "Conecte a plataforma antes de vincular produtos.");
  const course = await db.course.findFirst({ where: { id: d.courseId, companyId }, select: { id: true } });
  if (!course) throw new AppError("INVALID", "Curso não encontrado nesta empresa.");
  await db.externalProductMap.upsert({
    where: { integrationId_externalProductId_courseId: { integrationId: integ.id, externalProductId: d.externalProductId, courseId: course.id } },
    create: { integrationId: integ.id, externalProductId: d.externalProductId, courseId: course.id },
    update: {},
  });
  await audit({ action: "integration.product_mapped", companyId, actorUserId: ctx.userId, entityType: "integration", entityId: d.provider, metadata: { productId: d.externalProductId, courseId: course.id }, ip: ctx.ip, userAgent: ctx.userAgent });
}

export async function removeProductMap(ctx: AuthContext, id: string) {
  assertCan(ctx, "company.settings");
  const r = await db.externalProductMap.deleteMany({ where: { id, integration: { companyId: ctx.companyId! } } });
  if (!r.count) throw new AppError("NOT_FOUND", "Vínculo não encontrado.");
}

