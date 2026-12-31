import { CURRENT } from "@/server/enrollments";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { invalid, notFound } from "@/lib/errors";
import { assertCan, type AuthContext } from "@/lib/rbac/context";
import { rateLimit } from "@/lib/ratelimit";
import { log } from "@/lib/log";

/**
 * Avisos: cada aviso vira uma linha no sininho da pessoa e, se ela ativou no aparelho, uma notificação
 * no celular ou computador (Web Push, padrão dos navegadores, sem loja de aplicativos).
 * Os avisos são gravados dentro da mesma transação do fato (compra aprovada, certificado etc.) e o
 * envio para os aparelhos é feito depois pelo worker, para nunca atrasar nem desfazer a operação.
 */

type Tx = Prisma.TransactionClient | typeof db;

export type NotifyInput = { title: string; body: string; url?: string | null; kind?: string };

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
/** Só caminhos internos: um aviso nunca leva a outro site. */
export function safePath(url: string | null | undefined) {
  if (!url) return null;
  const u = url.trim();
  return /^\/(?!\/)[\w\-./?=&%#~+]*$/.test(u) ? u : null;
}

export async function notify(tx: Tx, companyId: string, userIds: string[], n: NotifyInput, broadcastId?: string) {
  const ids = [...new Set(userIds)];
  if (!ids.length) return 0;
  const data = ids.map((userId) => ({
    companyId, userId, broadcastId: broadcastId ?? null, kind: n.kind ?? "info",
    title: clip(n.title, 120), body: clip(n.body, 400), url: safePath(n.url),
  }));
  for (let i = 0; i < data.length; i += 1000) await tx.notification.createMany({ data: data.slice(i, i + 1000) });
  return ids.length;
}

// ───────────────────────────────────────────── sininho do aluno

export async function myNotifications(ctx: AuthContext, take = 50) {
  return db.notification.findMany({
    where: { userId: ctx.userId, companyId: ctx.companyId ?? undefined },
    orderBy: { createdAt: "desc" }, take,
    select: { id: true, title: true, body: true, url: true, kind: true, readAt: true, createdAt: true },
  });
}

export async function unreadCount(ctx: AuthContext) {
  if (!ctx.companyId) return 0;
  return db.notification.count({ where: { userId: ctx.userId, companyId: ctx.companyId, readAt: null } });
}

export async function markRead(ctx: AuthContext, id?: string) {
  await db.notification.updateMany({
    where: { userId: ctx.userId, companyId: ctx.companyId ?? undefined, readAt: null, ...(id ? { id } : {}) },
    data: { readAt: new Date() },
  });
}

// ───────────────────────────────────────────── aparelhos (Web Push)

export function vapidConfig() {
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) return null;
  const subject = process.env.VAPID_SUBJECT?.trim() || `mailto:${(process.env.SMTP_FROM?.match(/<([^>]+)>/)?.[1]) || "contato@nexo.academy"}`;
  return { subject, publicKey, privateKey };
}

export const pushPublicKey = () => vapidConfig()?.publicKey ?? null;

/** Só os serviços de push dos navegadores (Chrome/Android, Firefox, Safari/iPhone, Edge/Windows): nunca um endereço qualquer. */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/, /^([a-z0-9-]+\.)*push\.apple\.com$/, /^([a-z0-9-]+\.)*notify\.windows\.com$/];
export function isPushEndpoint(endpoint: string) {
  try {
    const u = new URL(endpoint);
    return u.protocol === "https:" && !u.port && !u.username && !u.password && PUSH_HOSTS.some((re) => re.test(u.hostname.toLowerCase()));
  } catch { return false; }
}

const deviceSchema = z.object({
  endpoint: z.string().max(1000).refine(isPushEndpoint, "Serviço de notificação não reconhecido."),
  keys: z.object({ p256dh: z.string().min(20).max(200), auth: z.string().min(8).max(100) }),
});

export async function registerDevice(ctx: AuthContext, input: unknown, userAgent?: string | null) {
  if (!ctx.companyId) throw invalid("Escolha uma empresa.");
  await rateLimit(`push-device:${ctx.userId}`, 20, 3600_000);
  const d = deviceSchema.parse(input);
  const data = { companyId: ctx.companyId, userId: ctx.userId, p256dh: d.keys.p256dh, auth: d.keys.auth, userAgent: userAgent?.slice(0, 300) ?? null, lastUsedAt: new Date() };
  await db.pushDevice.upsert({ where: { endpoint: d.endpoint }, create: { endpoint: d.endpoint, ...data }, update: data });
}

export async function removeDevice(ctx: AuthContext, endpoint: string) {
  await db.pushDevice.deleteMany({ where: { endpoint, userId: ctx.userId } });
}

/** Este aparelho está ligado à pessoa e à empresa atuais? (outra pessoa ou empresa no mesmo navegador precisa ativar de novo) */
export async function deviceIsMine(ctx: AuthContext, endpoint: string) {
  if (!ctx.companyId || !endpoint) return false;
  return !!(await db.pushDevice.findFirst({ where: { endpoint, userId: ctx.userId, companyId: ctx.companyId }, select: { id: true } }));
}

export async function myDeviceCount(ctx: AuthContext) {
  return db.pushDevice.count({ where: { userId: ctx.userId, companyId: ctx.companyId ?? undefined } });
}

type Sender = (device: { endpoint: string; p256dh: string; auth: string }, payload: string) => Promise<void>;

async function webPushSender(): Promise<Sender | null> {
  const vapid = vapidConfig();
  if (!vapid) return null;
  const webpush = await import("web-push");
  return async (device, payload) => {
    await webpush.sendNotification({ endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } }, payload, { vapidDetails: vapid, TTL: 24 * 3600, urgency: "normal" });
  };
}

/**
 * Envia para os aparelhos os avisos ainda não enviados (chamado pelo worker).
 * Aparelho que o navegador diz não existir mais (404/410) é apagado. Avisos com mais de um dia não vão para o celular.
 */
export async function deliverPush(limit = 200, sender?: Sender | null) {
  const send = sender === undefined ? await webPushSender() : sender;
  const pending = await db.notification.findMany({ where: { pushedAt: null }, orderBy: { createdAt: "asc" }, take: limit, select: { id: true, companyId: true, userId: true, title: true, body: true, url: true, createdAt: true } });
  if (!pending.length) return 0;
  let sent = 0;
  const dayAgo = Date.now() - 24 * 3600_000;
  for (const n of pending) {
    // Marca antes de enviar: se o worker cair no meio, o aviso não é repetido.
    const claimed = await db.notification.updateMany({ where: { id: n.id, pushedAt: null }, data: { pushedAt: new Date() } });
    if (!claimed.count || !send || n.createdAt.getTime() < dayAgo) continue;
    const devices = await db.pushDevice.findMany({ where: { userId: n.userId, companyId: n.companyId } });
    const payload = JSON.stringify({ title: n.title, body: n.body, url: n.url ?? "/avisos", tag: n.id });
    for (const d of devices) {
      if (!isPushEndpoint(d.endpoint)) { await db.pushDevice.deleteMany({ where: { id: d.id } }); continue; }
      try {
        await send(d, payload);
        sent++;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) await db.pushDevice.deleteMany({ where: { id: d.id } });
        else log("warn", "push falhou", { status, device: d.id });
      }
    }
  }
  return sent;
}

// ───────────────────────────────────────────── avisos da escola para os alunos

const broadcastSchema = z.object({
  title: z.string().trim().min(3, "Escreva um título.").max(80),
  body: z.string().trim().min(3, "Escreva a mensagem.").max(300),
  url: z.string().trim().max(300).optional().or(z.literal("")),
  courseId: z.string().trim().optional().or(z.literal("")),
});

export async function audienceFor(companyId: string, courseId: string | null) {
  if (courseId) {
    const rows = await db.enrollment.findMany({
      where: { companyId, courseId, ...CURRENT, status: { in: ["ACTIVE", "COMPLETED"] }, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }], user: { status: "ACTIVE" } },
      select: { userId: true },
    });
    return rows.map((r) => r.userId);
  }
  const rows = await db.membership.findMany({ where: { companyId, status: "ACTIVE", user: { status: "ACTIVE" } }, select: { userId: true } });
  return rows.map((r) => r.userId);
}

export async function sendBroadcast(ctx: AuthContext, input: unknown) {
  assertCan(ctx, "notifications.send");
  const companyId = ctx.companyId!;
  const d = broadcastSchema.parse(input);
  const url = d.url ? safePath(d.url) : null;
  if (d.url && !url) throw invalid("O link precisa ser uma página da própria plataforma, como /aprender.");
  const courseId = d.courseId || null;
  if (courseId && !(await db.course.findFirst({ where: { id: courseId, companyId }, select: { id: true } }))) throw notFound("Curso não encontrado.");
  await rateLimit(`broadcast:${companyId}`, 20, 24 * 3600_000);
  const users = await audienceFor(companyId, courseId);
  if (!users.length) throw invalid(courseId ? "Nenhum aluno ativo neste curso." : "Nenhuma pessoa ativa na empresa.");
  return db.$transaction(async (tx) => {
    const b = await tx.notificationBroadcast.create({ data: { companyId, authorId: ctx.userId, courseId, title: d.title, body: d.body, url, recipients: users.length } });
    await notify(tx, companyId, users, { title: d.title, body: d.body, url, kind: "broadcast" }, b.id);
    await audit({ action: "notification.broadcast", companyId, actorUserId: ctx.userId, entityType: "notification_broadcast", entityId: b.id, metadata: { recipients: users.length, courseId }, ip: ctx.ip, userAgent: ctx.userAgent }, tx);
    return b;
  }, { timeout: 60_000 });
}

export async function listBroadcasts(ctx: AuthContext) {
  assertCan(ctx, "notifications.send");
  const rows = await db.notificationBroadcast.findMany({
    where: { companyId: ctx.companyId! }, orderBy: { createdAt: "desc" }, take: 30,
    include: { author: { select: { name: true } }, _count: { select: { notifications: { where: { readAt: { not: null } } } } } },
  });
  const courseIds = [...new Set(rows.map((r) => r.courseId).filter((x): x is string => !!x))];
  const courses = new Map((await db.course.findMany({ where: { id: { in: courseIds } }, select: { id: true, title: true } })).map((c) => [c.id, c.title]));
  return rows.map((r) => ({ ...r, courseTitle: r.courseId ? courses.get(r.courseId) ?? "Curso removido" : null, readCount: r._count.notifications }));
}
