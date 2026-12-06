import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { conflict, forbidden, invalid, notFound } from "@/lib/errors";
import { can, type AuthContext } from "@/lib/rbac/context";
import { appUrl, sendMail } from "@/lib/mail";
import { icsEvent } from "@/lib/ics";
import { parseLocalDateTime } from "@/lib/tz";
import { companyTz, loadOwnMentor } from "./mentors";

type Tx = Prisma.TransactionClient;

export const GROUP_STATUS = { DRAFT: "Rascunho", OPEN: "Inscrições abertas", CLOSED: "Em andamento", FINISHED: "Encerrado" } as const;

const reais = (v: string) => Math.round(Number(v.replace(/\./g, "").replace(",", ".")) * 100);
const httpsUrl = z.string().trim().optional().transform((v) => v || null).refine((v) => v === null || /^https:\/\/\S+$/.test(v), "Use um link https.");

const groupSchema = z.object({
  title: z.string().trim().min(3, "Informe o nome do grupo.").max(160),
  description: z.string().trim().max(5000).optional().transform((v) => v || null),
  capacity: z.coerce.number().int().min(2, "Mínimo de 2 participantes.").max(500),
  price: z.string().trim().min(1, "Informe o preço (0 para gratuito).").transform(reais).refine((v) => Number.isFinite(v) && v >= 0 && v <= 100_000_000, "Preço inválido."),
  meetingUrl: httpsUrl,
  minAttendancePercent: z.coerce.number().int().min(0).max(100),
});

async function loadOwnGroup(ctx: AuthContext, id: string) {
  const g = await db.mentorshipGroup.findUnique({ where: { id }, include: { mentor: true } });
  if (!g || g.companyId !== ctx.companyId) throw notFound("Grupo não encontrado.");
  if (g.mentor.userId !== ctx.userId && !can(ctx, "mentorships.manage_all")) throw forbidden("Só o mentor do grupo pode alterá-lo.");
  return g;
}

export async function saveGroup(ctx: AuthContext, id: string | null, input: unknown) {
  const d = groupSchema.parse(input);
  const data = { title: d.title, description: d.description, capacity: d.capacity, priceCents: d.price, meetingUrl: d.meetingUrl, minAttendancePercent: d.minAttendancePercent };
  if (id) {
    const g = await loadOwnGroup(ctx, id);
    const members = await db.groupMember.count({ where: { groupId: id, status: "ACTIVE" } });
    if (d.capacity < members) throw invalid(`O grupo já tem ${members} participantes.`);
    await db.mentorshipGroup.update({ where: { id: g.id }, data });
    return id;
  }
  const m = await loadOwnMentor(ctx, { active: true });
  const g = await db.mentorshipGroup.create({ data: { ...data, companyId: m.companyId, mentorId: m.id } });
  await audit({ action: "mentorship.group_created", companyId: m.companyId, actorUserId: ctx.userId, entityType: "mentorship_group", entityId: g.id });
  return g.id;
}

export async function setGroupStatus(ctx: AuthContext, id: string, status: "DRAFT" | "OPEN" | "CLOSED" | "FINISHED") {
  const g = await loadOwnGroup(ctx, id);
  if (status === "OPEN" && !(await db.groupSession.count({ where: { groupId: id } }))) throw invalid("Cadastre ao menos um encontro antes de abrir as inscrições.");
  await db.mentorshipGroup.update({ where: { id: g.id }, data: { status } });
}

const sessionSchema = z.object({
  title: z.string().trim().min(2, "Informe o título do encontro.").max(160),
  startsAt: z.coerce.date(),
  minutes: z.coerce.number().int().min(15).max(480),
  meetingUrl: httpsUrl,
});

export async function addGroupSession(ctx: AuthContext, groupId: string, input: unknown) {
  const g = await loadOwnGroup(ctx, groupId);
  const raw = (input ?? {}) as Record<string, unknown>;
  const d = sessionSchema.parse({ ...raw, startsAt: parseLocalDateTime(raw.startsAt, await companyTz(g.companyId)) });
  if (isNaN(d.startsAt.getTime()) || d.startsAt <= new Date()) throw invalid("Escolha uma data futura.");
  const endsAt = new Date(d.startsAt.getTime() + d.minutes * 60_000);
  const clash = await db.mentorshipBooking.findFirst({ where: { mentorId: g.mentorId, status: "CONFIRMED", startsAt: { lt: endsAt }, endsAt: { gt: d.startsAt } } });
  if (clash) throw conflict("Você tem uma sessão individual neste horário.");
  const s = await db.groupSession.create({ data: { groupId, title: d.title, startsAt: d.startsAt, endsAt, meetingUrl: d.meetingUrl } });
  if (g.status !== "DRAFT") await notifyMembers(groupId, `Novo encontro: ${d.title}`, s.id);
  return s;
}

const sessionUpdate = z.object({
  recordingUrl: httpsUrl,
  materials: z.string().trim().max(5000).optional().transform((v) => v || null),
  meetingUrl: httpsUrl,
});

export async function updateGroupSession(ctx: AuthContext, sessionId: string, input: unknown) {
  const s = await db.groupSession.findUnique({ where: { id: sessionId } });
  if (!s) throw notFound();
  await loadOwnGroup(ctx, s.groupId);
  await db.groupSession.update({ where: { id: sessionId }, data: sessionUpdate.parse(input) });
}

export async function deleteGroupSession(ctx: AuthContext, sessionId: string) {
  const s = await db.groupSession.findUnique({ where: { id: sessionId } });
  if (!s) throw notFound();
  await loadOwnGroup(ctx, s.groupId);
  if (s.startsAt <= new Date()) throw invalid("Encontros já realizados ficam no histórico.");
  await db.groupSession.delete({ where: { id: sessionId } });
}

/** Lista de presença do encontro (marcada pelo mentor). */
export async function markAttendance(ctx: AuthContext, sessionId: string, presentUserIds: string[]) {
  const s = await db.groupSession.findUnique({ where: { id: sessionId } });
  if (!s) throw notFound();
  await loadOwnGroup(ctx, s.groupId);
  if (s.startsAt > new Date()) throw invalid("A presença é registrada depois do início do encontro.");
  const members = await db.groupMember.findMany({ where: { groupId: s.groupId, status: "ACTIVE" }, select: { userId: true } });
  const present = new Set(presentUserIds);
  await db.$transaction(members.map((m) => db.groupAttendance.upsert({
    where: { sessionId_userId: { sessionId, userId: m.userId } },
    create: { sessionId, userId: m.userId, present: present.has(m.userId) },
    update: { present: present.has(m.userId) },
  })));
}

/** Entra no grupo (gratuito) ou é chamado pelo pagamento aprovado. Respeita o limite de vagas. */
export async function addMember(tx: Tx, groupId: string, userId: string, orderId: string | null) {
  await tx.$queryRaw`SELECT id FROM "MentorshipGroup" WHERE id = ${groupId} FOR UPDATE`;
  const g = await tx.mentorshipGroup.findUniqueOrThrow({ where: { id: groupId } });
  const existing = await tx.groupMember.findUnique({ where: { groupId_userId: { groupId, userId } } });
  if (existing?.status === "ACTIVE") return existing;
  const count = await tx.groupMember.count({ where: { groupId, status: "ACTIVE" } });
  // Pagamento já aprovado entra mesmo se a última vaga foi ocupada durante o pagamento (registrado na auditoria).
  if (count >= g.capacity && !orderId) throw conflict("As vagas deste grupo estão esgotadas.");
  if (count >= g.capacity) await tx.auditLog.create({ data: { action: "mentorship.group_over_capacity", companyId: g.companyId, entityType: "mentorship_group", entityId: g.id, metadata: { userId, orderId } } });
  return existing
    ? tx.groupMember.update({ where: { id: existing.id }, data: { status: "ACTIVE", orderId, joinedAt: new Date() } })
    : tx.groupMember.create({ data: { groupId, userId, orderId } });
}

export async function joinFreeGroup(ctx: AuthContext, groupId: string) {
  if (!ctx.companyId || !can(ctx, "learning.self")) throw forbidden();
  const g = await db.mentorshipGroup.findUnique({ where: { id: groupId }, include: { mentor: true } });
  if (!g || g.companyId !== ctx.companyId || g.status !== "OPEN") throw notFound("Grupo indisponível.");
  if (g.priceCents > 0) throw invalid("Este grupo é pago: adicione ao carrinho.");
  if (g.mentor.userId === ctx.userId) throw invalid("Você é o mentor deste grupo.");
  await db.$transaction((tx) => addMember(tx, groupId, ctx.userId, null));
}

export async function removeMember(ctx: AuthContext, groupId: string, userId: string) {
  await loadOwnGroup(ctx, groupId);
  await db.groupMember.updateMany({ where: { groupId, userId }, data: { status: "REMOVED" } });
  await audit({ action: "mentorship.member_removed", companyId: ctx.companyId, actorUserId: ctx.userId, entityType: "mentorship_group", entityId: groupId, metadata: { userId } });
}

export async function removeMembersForOrder(tx: Tx, orderId: string) {
  await tx.groupMember.updateMany({ where: { orderId, status: "ACTIVE" }, data: { status: "REMOVED" } });
}

/** Membro ativo, mentor do grupo ou administração. */
async function groupAccess(ctx: AuthContext, groupId: string) {
  const g = await db.mentorshipGroup.findUnique({ where: { id: groupId }, include: { mentor: { include: { user: { select: { name: true } } } } } });
  if (!g || g.companyId !== ctx.companyId) throw notFound("Grupo não encontrado.");
  const mentor = g.mentor.userId === ctx.userId || can(ctx, "mentorships.manage_all");
  const member = await db.groupMember.findUnique({ where: { groupId_userId: { groupId, userId: ctx.userId } } });
  return { g, mentor, member: member?.status === "ACTIVE" };
}

export async function getGroup(ctx: AuthContext, groupId: string) {
  const { g, mentor, member } = await groupAccess(ctx, groupId);
  if (!mentor && !member && (g.status !== "OPEN" && g.status !== "CLOSED")) throw notFound("Grupo não encontrado.");
  const [members, sessions] = await Promise.all([
    db.groupMember.findMany({ where: { groupId, status: "ACTIVE" }, orderBy: { joinedAt: "asc" }, include: { user: { select: { id: true, name: true } } } }),
    db.groupSession.findMany({ where: { groupId }, orderBy: { startsAt: "asc" }, include: { attendance: true } }),
  ]);
  const inside = mentor || member;
  const posts = inside ? await db.groupPost.findMany({
    where: { groupId, parentId: null }, orderBy: { createdAt: "desc" }, take: 50,
    include: { author: { select: { name: true } }, replies: { orderBy: { createdAt: "asc" }, include: { author: { select: { name: true } } } } },
  }) : [];
  const past = sessions.filter((s) => s.startsAt <= new Date());
  const attendance = (userId: string) => {
    const marked = past.filter((s) => s.attendance.length);
    if (!marked.length) return null;
    return Math.round((marked.filter((s) => s.attendance.some((a) => a.userId === userId && a.present)).length / marked.length) * 100);
  };
  return {
    group: g, isMentor: mentor, isMember: member, seatsLeft: Math.max(0, g.capacity - members.length),
    // Lista de participantes e links só para quem está no grupo.
    members: mentor ? members.map((m) => ({ ...m, attendance: attendance(m.userId) })) : [],
    myAttendance: member ? attendance(ctx.userId) : null,
    sessions: sessions.map((s) => ({ ...s, meetingUrl: inside ? s.meetingUrl ?? g.meetingUrl : null, recordingUrl: inside ? s.recordingUrl : null, materials: inside ? s.materials : null })),
    posts,
  };
}

const postSchema = z.object({
  body: z.string().trim().min(2, "Escreva a mensagem.").max(5000),
  kind: z.enum(["POST", "QUESTION", "ANNOUNCEMENT"]).default("POST"),
  parentId: z.string().optional().transform((v) => v || null),
});

export async function postToGroup(ctx: AuthContext, groupId: string, input: unknown) {
  const { mentor, member, g } = await groupAccess(ctx, groupId);
  if (!mentor && !member) throw forbidden("Só participantes do grupo podem publicar.");
  const d = postSchema.parse(input);
  if (d.kind === "ANNOUNCEMENT" && !mentor) throw forbidden("Só o mentor publica comunicados.");
  if (d.parentId) {
    const parent = await db.groupPost.findUnique({ where: { id: d.parentId } });
    if (!parent || parent.groupId !== groupId || parent.parentId) throw invalid("Resposta inválida.");
  }
  const p = await db.groupPost.create({ data: { groupId, authorId: ctx.userId, body: d.body, kind: d.parentId ? "POST" : d.kind, parentId: d.parentId } });
  if (d.kind === "ANNOUNCEMENT" && !d.parentId) await notifyMembers(g.id, `Comunicado: ${g.title}`);
  return p;
}

export async function deletePost(ctx: AuthContext, postId: string) {
  const p = await db.groupPost.findUnique({ where: { id: postId } });
  if (!p) throw notFound();
  const { mentor } = await groupAccess(ctx, p.groupId);
  if (p.authorId !== ctx.userId && !mentor) throw forbidden("Você só remove as próprias mensagens.");
  await db.groupPost.delete({ where: { id: postId } });
}

export async function listOpenGroups(ctx: AuthContext) {
  if (!ctx.companyId) return [];
  const groups = await db.mentorshipGroup.findMany({
    where: { companyId: ctx.companyId, status: "OPEN", mentor: { status: "ACTIVE" } }, orderBy: { createdAt: "desc" },
    include: { mentor: { include: { user: { select: { name: true } } } }, sessions: { orderBy: { startsAt: "asc" }, take: 1, where: { startsAt: { gt: new Date() } } }, _count: { select: { members: { where: { status: "ACTIVE" } }, sessions: true } } },
  });
  return groups.map((g) => ({ ...g, seatsLeft: Math.max(0, g.capacity - g._count.members) }));
}

export async function myGroups(ctx: AuthContext) {
  return db.groupMember.findMany({
    where: { userId: ctx.userId, status: "ACTIVE", group: { companyId: ctx.companyId ?? undefined } },
    include: { group: { include: { mentor: { include: { user: { select: { name: true } } } }, sessions: { where: { endsAt: { gt: new Date() } }, orderBy: { startsAt: "asc" }, take: 1 } } } },
  });
}

export async function mentorGroups(ctx: AuthContext) {
  const m = await loadOwnMentor(ctx);
  return db.mentorshipGroup.findMany({ where: { mentorId: m.id }, orderBy: { createdAt: "desc" }, include: { _count: { select: { members: { where: { status: "ACTIVE" } }, sessions: true } } } });
}

async function notifyMembers(groupId: string, subject: string, sessionId?: string) {
  const g = await db.mentorshipGroup.findUnique({ where: { id: groupId }, include: { members: { where: { status: "ACTIVE" }, include: { user: true } } } });
  if (!g) return;
  const s = sessionId ? await db.groupSession.findUnique({ where: { id: sessionId } }) : null;
  const tz = await companyTz(g.companyId);
  const ics = s ? icsEvent({ uid: s.id, start: s.startsAt, end: s.endsAt, title: `${g.title}: ${s.title}`, location: s.meetingUrl ?? g.meetingUrl, description: appUrl(`/mentorias/grupos/${g.id}`) }) : null;
  for (const m of g.members) {
    await sendMail({
      to: m.user.email, subject,
      text: `Olá, ${m.user.name.split(" ")[0]}.\n\n${subject}${s ? `\nQuando: ${s.startsAt.toLocaleString("pt-BR", { timeZone: tz, dateStyle: "full", timeStyle: "short" })}` : ""}\n\nAcesse o grupo: ${appUrl(`/mentorias/grupos/${g.id}`)}`,
      attachments: ics ? [{ filename: "encontro.ics", content: ics, contentType: "text/calendar; charset=utf-8" }] : undefined,
    });
  }
}

/** Lembretes dos encontros coletivos 24 h antes (worker). */
export async function sendGroupReminders() {
  const rows = await db.groupSession.findMany({ where: { reminderSentAt: null, startsAt: { gt: new Date(), lte: new Date(Date.now() + 24 * 3600_000) }, group: { status: { in: ["OPEN", "CLOSED"] } } }, select: { id: true, groupId: true, title: true } });
  for (const s of rows) {
    const claimed = await db.groupSession.updateMany({ where: { id: s.id, reminderSentAt: null }, data: { reminderSentAt: new Date() } });
    if (claimed.count) await notifyMembers(s.groupId, `Lembrete: ${s.title} acontece em breve`);
  }
  return rows.length;
}
