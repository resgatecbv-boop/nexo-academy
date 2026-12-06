import { z } from "zod";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { conflict, forbidden, invalid, notFound } from "@/lib/errors";
import { can, type AuthContext } from "@/lib/rbac/context";
import { appUrl, sendMail } from "@/lib/mail";
import { icsEvent } from "@/lib/ics";
import { rateLimit } from "@/lib/ratelimit";
import { availableSlots, companyTz, loadOwnMentor } from "./mentors";

type Tx = Prisma.TransactionClient;

export const BOOKING_STATUS = { CONFIRMED: "Confirmada", CANCELLED: "Cancelada", COMPLETED: "Realizada", NO_SHOW: "Aluno não compareceu" } as const;

const fmt = (d: Date, tz: string) => d.toLocaleString("pt-BR", { timeZone: tz, dateStyle: "full", timeStyle: "short" });

function buyer(ctx: AuthContext) {
  if (!ctx.companyId) throw forbidden("Selecione uma empresa.");
  if (!can(ctx, "learning.self")) throw forbidden("Sua conta não pode agendar mentorias nesta empresa.");
  return ctx.companyId;
}

/** Créditos disponíveis (não revogados, não vencidos, com saldo). */
function availableCreditWhere(userId: string, mentorId?: string): Prisma.MentorshipCreditWhereInput {
  return { userId, ...(mentorId ? { mentorId } : {}), revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] };
}

export async function myCredits(ctx: AuthContext, mentorId?: string) {
  const rows = await db.mentorshipCredit.findMany({
    where: { ...availableCreditWhere(ctx.userId, mentorId), companyId: ctx.companyId ?? undefined },
    orderBy: [{ expiresAt: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
    include: { mentor: { include: { user: { select: { name: true } } } }, package: { select: { title: true } } },
  });
  return rows.filter((c) => c.used < c.total).map((c) => ({ ...c, remaining: c.total - c.used }));
}

/** Pacote gratuito (ex.: sessão experimental): uma vez por aluno. */
export async function claimFreePackage(ctx: AuthContext, packageId: string) {
  const companyId = buyer(ctx);
  const p = await db.mentorshipPackage.findUnique({ where: { id: packageId }, include: { mentor: true } });
  if (!p || p.companyId !== companyId || !p.active || p.mentor.status !== "ACTIVE") throw notFound("Pacote indisponível.");
  if (p.priceCents > 0) throw invalid("Este pacote é pago: adicione ao carrinho.");
  if (await db.mentorshipCredit.findFirst({ where: { userId: ctx.userId, packageId } })) throw conflict("Você já usou este pacote gratuito.");
  return db.mentorshipCredit.create({
    data: { companyId, userId: ctx.userId, mentorId: p.mentorId, packageId, total: p.sessions, expiresAt: p.validityDays ? new Date(Date.now() + p.validityDays * 86_400_000) : null },
  });
}

/** Concede sessões vindas de um pedido pago (chamado pelo processamento do pagamento). */
export async function grantCreditsForOrder(tx: Tx, order: { id: string; companyId: string; userId: string }, packageId: string) {
  const p = await tx.mentorshipPackage.findUnique({ where: { id: packageId } });
  if (!p) return;
  if (await tx.mentorshipCredit.findFirst({ where: { orderId: order.id, packageId } })) return; // idempotente
  await tx.mentorshipCredit.create({
    data: { companyId: order.companyId, userId: order.userId, mentorId: p.mentorId, packageId, orderId: order.id, total: p.sessions, expiresAt: p.validityDays ? new Date(Date.now() + p.validityDays * 86_400_000) : null },
  });
}

/** Reembolso: revoga os créditos do pedido e cancela as sessões futuras feitas com eles. */
export async function revokeCreditsForOrder(tx: Tx, orderId: string) {
  const credits = await tx.mentorshipCredit.findMany({ where: { orderId, revokedAt: null }, select: { id: true } });
  if (!credits.length) return;
  const ids = credits.map((c) => c.id);
  await tx.mentorshipCredit.updateMany({ where: { id: { in: ids } }, data: { revokedAt: new Date() } });
  await tx.mentorshipBooking.updateMany({
    where: { creditId: { in: ids }, status: "CONFIRMED", startsAt: { gt: new Date() } },
    data: { status: "CANCELLED", cancelledAt: new Date(), cancelReason: "Pedido reembolsado" },
  });
}

function isOverlap(e: unknown) {
  const msg = e instanceof Error ? e.message : String(e);
  return /no_overlap|23P01|exclusion constraint/i.test(msg);
}

async function notify(bookingId: string, kind: "confirmed" | "cancelled" | "rescheduled" | "reminder") {
  const b = await db.mentorshipBooking.findUnique({ where: { id: bookingId }, include: { mentor: { include: { user: true } }, student: true } });
  if (!b) return;
  const tz = await companyTz(b.companyId);
  const when = fmt(b.startsAt, tz);
  const link = b.meetingUrl ?? b.mentor.meetingUrl;
  const subject = {
    confirmed: `Mentoria agendada: ${when}`,
    cancelled: `Mentoria cancelada: ${when}`,
    rescheduled: `Mentoria reagendada para ${when}`,
    reminder: `Lembrete: mentoria ${when}`,
  }[kind];
  const ics = icsEvent({
    uid: b.id, start: b.startsAt, end: b.endsAt, title: `Mentoria com ${b.mentor.user.name}`,
    description: `Tema: ${b.topic}\n${appUrl("/mentorias/minhas")}`, location: link, cancelled: kind === "cancelled",
    sequence: Math.floor((b.updatedAt.getTime() - b.createdAt.getTime()) / 1000),
  });
  for (const [to, other] of [[b.student, b.mentor.user], [b.mentor.user, b.student]] as const) {
    await sendMail({
      to: to.email, subject,
      text: `Olá, ${to.name.split(" ")[0]}.\n\n${subject}.\nCom: ${other.name}\nTema: ${b.topic}\n${kind === "cancelled" ? `Motivo: ${b.cancelReason ?? "não informado"}\n` : link ? `Sala: ${link}\n` : "O link da sala será informado pelo mentor.\n"}\nDetalhes: ${appUrl("/mentorias/minhas")}`,
      attachments: kind === "reminder" ? undefined : [{ filename: "mentoria.ics", content: ics, contentType: "text/calendar; charset=utf-8" }],
    });
  }
}

const bookSchema = z.object({
  mentorId: z.string().min(1),
  startsAt: z.coerce.date(),
  topic: z.string().trim().min(3, "Informe o tema da sessão.").max(200),
  questions: z.string().trim().max(3000).optional().transform((v) => v || null),
});

/** Reserva uma sessão: confere o horário livre, consome um crédito e grava em uma transação. */
export async function bookSession(ctx: AuthContext, input: unknown) {
  const companyId = buyer(ctx);
  const d = bookSchema.parse(input);
  await rateLimit(`booking:${ctx.userId}`, 20, 3600_000);
  const mentor = await db.mentorProfile.findUnique({ where: { id: d.mentorId } });
  if (!mentor || mentor.companyId !== companyId || mentor.status !== "ACTIVE") throw notFound("Mentor indisponível.");
  if (mentor.userId === ctx.userId) throw invalid("Você não pode agendar uma sessão consigo mesmo.");
  const slot = (await availableSlots(mentor.id, 60)).find((s) => s.start.getTime() === d.startsAt.getTime());
  if (!slot) throw conflict("Este horário não está mais disponível. Escolha outro.");
  let id: string;
  try {
    id = await db.$transaction(async (tx) => {
      const credits = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "MentorshipCredit"
        WHERE "userId" = ${ctx.userId} AND "mentorId" = ${mentor.id} AND "revokedAt" IS NULL AND used < total
          AND ("expiresAt" IS NULL OR "expiresAt" > now())
        ORDER BY "expiresAt" ASC NULLS LAST, "createdAt" ASC LIMIT 1 FOR UPDATE`;
      if (!credits.length) throw invalid("Você não tem sessões disponíveis com este mentor. Adquira um pacote primeiro.");
      await tx.mentorshipCredit.update({ where: { id: credits[0].id }, data: { used: { increment: 1 } } });
      const b = await tx.mentorshipBooking.create({
        data: { companyId, mentorId: mentor.id, studentId: ctx.userId, creditId: credits[0].id, startsAt: slot.start, endsAt: slot.end, topic: d.topic, questions: d.questions, meetingUrl: mentor.meetingUrl },
      });
      await audit({ action: "mentorship.booked", companyId, actorUserId: ctx.userId, entityType: "mentorship_booking", entityId: b.id, metadata: { mentorId: mentor.id, startsAt: slot.start.toISOString() }, ip: ctx.ip, userAgent: ctx.userAgent }, tx);
      return b.id;
    });
  } catch (e) {
    if (isOverlap(e)) throw conflict("Este horário acabou de ser reservado ou conflita com outra sessão sua. Escolha outro.");
    throw e;
  }
  await notify(id, "confirmed");
  return id;
}

async function loadBooking(ctx: AuthContext, id: string) {
  const b = await db.mentorshipBooking.findUnique({ where: { id }, include: { mentor: true } });
  if (!b || b.companyId !== ctx.companyId) throw notFound("Sessão não encontrada.");
  const role = b.studentId === ctx.userId ? "student" : b.mentor.userId === ctx.userId ? "mentor" : can(ctx, "mentorships.manage_all") ? "admin" : null;
  if (!role) throw notFound("Sessão não encontrada.");
  return { b, role } as const;
}

/** Aluno dentro do prazo, mentor ou administração: devolve o crédito. Aluno fora do prazo: crédito consumido. */
export async function cancelBooking(ctx: AuthContext, id: string, reason: string) {
  const { b, role } = await loadBooking(ctx, id);
  if (b.status !== "CONFIRMED") throw invalid("Só sessões confirmadas podem ser canceladas.");
  if (b.startsAt <= new Date()) throw invalid("A sessão já começou.");
  const r = reason.trim().slice(0, 500);
  if (role !== "student" && r.length < 5) throw invalid("Informe o motivo do cancelamento ao aluno.");
  const inTime = b.startsAt.getTime() - Date.now() >= b.mentor.cancelHours * 3600_000;
  const returnCredit = role !== "student" || inTime;
  await db.$transaction(async (tx) => {
    await tx.mentorshipBooking.update({ where: { id }, data: { status: "CANCELLED", cancelledAt: new Date(), cancelledById: ctx.userId, cancelReason: r || null, creditReturned: returnCredit && !!b.creditId } });
    if (returnCredit && b.creditId) await tx.mentorshipCredit.update({ where: { id: b.creditId }, data: { used: { decrement: 1 } } });
    await audit({ action: "mentorship.cancelled", companyId: b.companyId, actorUserId: ctx.userId, entityType: "mentorship_booking", entityId: id, metadata: { by: role, creditReturned: returnCredit }, ip: ctx.ip, userAgent: ctx.userAgent }, tx);
  });
  await notify(id, "cancelled");
  return { creditReturned: returnCredit };
}

/** Reagenda para outro horário livre (aluno dentro do prazo, ou mentor). */
export async function rescheduleBooking(ctx: AuthContext, id: string, newStart: Date) {
  const { b, role } = await loadBooking(ctx, id);
  if (b.status !== "CONFIRMED" || b.startsAt <= new Date()) throw invalid("Esta sessão não pode mais ser reagendada.");
  if (role === "student" && b.startsAt.getTime() - Date.now() < b.mentor.cancelHours * 3600_000) {
    throw invalid(`Reagendamentos pelo aluno são aceitos até ${b.mentor.cancelHours} h antes da sessão.`);
  }
  const slot = (await availableSlots(b.mentorId, 60)).find((s) => s.start.getTime() === newStart.getTime());
  if (!slot) throw conflict("Este horário não está disponível.");
  try {
    await db.$transaction(async (tx) => {
      await tx.mentorshipBooking.update({ where: { id }, data: { startsAt: slot.start, endsAt: slot.end, reminderSentAt: null } });
      await audit({ action: "mentorship.rescheduled", companyId: b.companyId, actorUserId: ctx.userId, entityType: "mentorship_booking", entityId: id, metadata: { from: b.startsAt.toISOString(), to: slot.start.toISOString() } }, tx);
    });
  } catch (e) {
    if (isOverlap(e)) throw conflict("Este horário conflita com outra sessão.");
    throw e;
  }
  await notify(id, "rescheduled");
}

const finishSchema = z.object({
  status: z.enum(["COMPLETED", "NO_SHOW"]),
  mentorNotes: z.string().trim().max(5000).optional().transform((v) => v || null),
});

/** O mentor registra se a sessão aconteceu, com orientações e materiais. */
export async function finishBooking(ctx: AuthContext, id: string, input: unknown) {
  const { b, role } = await loadBooking(ctx, id);
  if (role !== "mentor" && role !== "admin") throw forbidden("Só o mentor registra o resultado da sessão.");
  if (b.status !== "CONFIRMED" && b.status !== "COMPLETED") throw invalid("Sessão cancelada.");
  if (b.startsAt > new Date()) throw invalid("A sessão ainda não começou.");
  const d = finishSchema.parse(input);
  await db.mentorshipBooking.update({ where: { id }, data: { status: d.status, mentorNotes: d.mentorNotes } });
  await audit({ action: "mentorship.finished", companyId: b.companyId, actorUserId: ctx.userId, entityType: "mentorship_booking", entityId: id, metadata: { status: d.status } });
}

export async function setBookingLink(ctx: AuthContext, id: string, url: string) {
  const { b, role } = await loadBooking(ctx, id);
  if (role === "student") throw forbidden();
  const v = url.trim();
  if (v && !/^https:\/\/\S+$/.test(v)) throw invalid("Use um link https.");
  await db.mentorshipBooking.update({ where: { id: b.id }, data: { meetingUrl: v || null } });
}

const rateSchema = z.object({
  rating: z.coerce.number().int().min(1, "Escolha de 1 a 5 estrelas.").max(5),
  review: z.string().trim().max(1000).optional().transform((v) => v || null),
});

export async function rateBooking(ctx: AuthContext, id: string, input: unknown) {
  const { b, role } = await loadBooking(ctx, id);
  if (role !== "student") throw forbidden("Só o aluno avalia a sessão.");
  if (b.status !== "COMPLETED") throw invalid("Só sessões realizadas podem ser avaliadas.");
  if (b.rating) throw conflict("Você já avaliou esta sessão.");
  const d = rateSchema.parse(input);
  await db.mentorshipBooking.update({ where: { id }, data: { rating: d.rating, review: d.review, ratedAt: new Date() } });
}

export async function myBookings(ctx: AuthContext) {
  const rows = await db.mentorshipBooking.findMany({
    where: { studentId: ctx.userId, companyId: ctx.companyId ?? undefined },
    orderBy: { startsAt: "desc" }, take: 100,
    include: { mentor: { include: { user: { select: { name: true } } } } },
  });
  const t = Date.now();
  return {
    upcoming: rows.filter((b) => b.status === "CONFIRMED" && b.endsAt.getTime() > t).reverse(),
    past: rows.filter((b) => !(b.status === "CONFIRMED" && b.endsAt.getTime() > t)),
  };
}

export async function mentorAgenda(ctx: AuthContext) {
  const m = await loadOwnMentor(ctx);
  const rows = await db.mentorshipBooking.findMany({
    where: { mentorId: m.id, startsAt: { gt: new Date(Date.now() - 60 * 86_400_000) } },
    orderBy: { startsAt: "asc" },
    include: { student: { select: { id: true, name: true, email: true } } },
  });
  const t = Date.now();
  return {
    mentor: m,
    upcoming: rows.filter((b) => b.status === "CONFIRMED" && b.endsAt.getTime() > t),
    toRecord: rows.filter((b) => b.status === "CONFIRMED" && b.startsAt.getTime() <= t),
    past: rows.filter((b) => b.status !== "CONFIRMED").reverse(),
  };
}

/** Lembretes 24 h antes (worker). */
export async function sendBookingReminders() {
  const soon = new Date(Date.now() + 24 * 3600_000);
  const rows = await db.mentorshipBooking.findMany({ where: { status: "CONFIRMED", reminderSentAt: null, startsAt: { gt: new Date(), lte: soon } }, select: { id: true } });
  for (const r of rows) {
    const claimed = await db.mentorshipBooking.updateMany({ where: { id: r.id, reminderSentAt: null }, data: { reminderSentAt: new Date() } });
    if (claimed.count) await notify(r.id, "reminder");
  }
  return rows.length;
}

// ───────────── plano de desenvolvimento

const goalSchema = z.object({
  studentId: z.string().min(1),
  title: z.string().trim().min(3, "Descreva a meta.").max(200),
  notes: z.string().trim().max(2000).optional().transform((v) => v || null),
  dueAt: z.string().trim().optional().transform((v) => (v ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T12:00:00Z` : v) : null)).refine((d) => d === null || !isNaN(d.getTime()), "Data inválida."),
});

export async function addGoal(ctx: AuthContext, input: unknown) {
  const m = await loadOwnMentor(ctx, { active: true });
  const d = goalSchema.parse(input);
  const hasRelation = await db.mentorshipBooking.findFirst({ where: { mentorId: m.id, studentId: d.studentId } });
  if (!hasRelation) throw forbidden("Você só define metas para seus mentorados.");
  return db.mentorshipGoal.create({ data: { mentorId: m.id, studentId: d.studentId, title: d.title, notes: d.notes, dueAt: d.dueAt } });
}

export async function toggleGoal(ctx: AuthContext, id: string) {
  const g = await db.mentorshipGoal.findUnique({ where: { id }, include: { mentor: true } });
  if (!g || (g.studentId !== ctx.userId && g.mentor.userId !== ctx.userId)) throw notFound("Meta não encontrada.");
  await db.mentorshipGoal.update({ where: { id }, data: { done: !g.done } });
}

export async function myGoals(ctx: AuthContext) {
  return db.mentorshipGoal.findMany({ where: { studentId: ctx.userId }, orderBy: [{ done: "asc" }, { dueAt: { sort: "asc", nulls: "last" } }], include: { mentor: { include: { user: { select: { name: true } } } } } });
}

export async function mentorStudents(ctx: AuthContext) {
  const m = await loadOwnMentor(ctx);
  const rows = await db.mentorshipBooking.findMany({ where: { mentorId: m.id }, distinct: ["studentId"], select: { student: { select: { id: true, name: true } } } });
  const goals = await db.mentorshipGoal.findMany({ where: { mentorId: m.id }, orderBy: [{ done: "asc" }, { createdAt: "asc" }] });
  return rows.map((r) => ({ ...r.student, goals: goals.filter((g) => g.studentId === r.student.id) }));
}
