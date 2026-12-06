import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { forbidden, invalid, notFound } from "@/lib/errors";
import { assertCan, can, type AuthContext } from "@/lib/rbac/context";
import { hhmmToMinutes, parseLocalDateTime, zonedParts, zonedToUtc } from "@/lib/tz";

export const MENTOR_STATUS = { PENDING: "Aguardando aprovação", ACTIVE: "Ativo", INACTIVE: "Inativo" } as const;

const httpsUrl = z.string().trim().optional().transform((v) => v || null)
  .refine((v) => v === null || /^https:\/\/[^\s]+$/.test(v), "Use um link https (Google Meet, Zoom, Teams…).");

/** Nome do serviço de videoconferência pelo endereço da sala. */
export function meetingProvider(url: string | null | undefined) {
  if (!url) return null;
  try {
    const h = new URL(url).hostname;
    if (h.endsWith("meet.google.com")) return "Google Meet";
    if (h.endsWith("zoom.us")) return "Zoom";
    if (h.endsWith("teams.microsoft.com") || h.endsWith("teams.live.com")) return "Microsoft Teams";
    return "Videoconferência";
  } catch { return null; }
}

export async function companyTz(companyId: string) {
  return (await db.company.findUnique({ where: { id: companyId }, select: { timezone: true } }))?.timezone ?? "America/Sao_Paulo";
}

// ───────────── perfil do mentor

const profileSchema = z.object({
  headline: z.string().trim().min(3, "Informe um título profissional.").max(160),
  bio: z.string().trim().max(5000).optional().transform((v) => v || null),
  specialties: z.string().trim().max(500).optional().transform((v) => (v ? [...new Set(v.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean))].slice(0, 12) : [])),
  sessionMinutes: z.coerce.number().int().refine((v) => [30, 45, 60, 90, 120].includes(v), "Duração inválida."),
  bufferMinutes: z.coerce.number().int().min(0).max(60),
  minNoticeHours: z.coerce.number().int().min(0).max(168),
  cancelHours: z.coerce.number().int().min(0).max(168),
  meetingUrl: httpsUrl,
  highlights: z.string().trim().max(1200).optional().transform((v) => (v ? v.split("\n").map((s) => s.trim().slice(0, 240)).filter(Boolean).slice(0, 4) : [])),
});

function requireMentorRole(ctx: AuthContext) {
  if (!ctx.companyId) throw forbidden("Selecione uma empresa.");
  assertCan(ctx, "mentorships.manage_own");
}

export async function getMyMentorProfile(ctx: AuthContext) {
  if (!ctx.companyId) return null;
  return db.mentorProfile.findUnique({
    where: { companyId_userId: { companyId: ctx.companyId, userId: ctx.userId } },
    include: { availability: { orderBy: [{ weekday: "asc" }, { startMinute: "asc" }] }, blocks: { where: { endsAt: { gt: new Date() } }, orderBy: { startsAt: "asc" } }, packages: { orderBy: { createdAt: "asc" } } },
  });
}

/** Perfil do próprio mentor; precisa existir e (para agir com alunos) estar ativo. */
export async function loadOwnMentor(ctx: AuthContext, opts: { active?: boolean } = {}) {
  requireMentorRole(ctx);
  const m = await db.mentorProfile.findUnique({ where: { companyId_userId: { companyId: ctx.companyId!, userId: ctx.userId } } });
  if (!m) throw invalid("Cadastre seu perfil de mentor primeiro.");
  if (opts.active && m.status !== "ACTIVE") throw forbidden("Seu perfil de mentor ainda não foi aprovado pela administração.");
  return m;
}

export async function saveMyMentorProfile(ctx: AuthContext, input: unknown) {
  requireMentorRole(ctx);
  const d = profileSchema.parse(input);
  const companyId = ctx.companyId!;
  const existing = await db.mentorProfile.findUnique({ where: { companyId_userId: { companyId, userId: ctx.userId } } });
  const m = await db.mentorProfile.upsert({
    where: { companyId_userId: { companyId, userId: ctx.userId } },
    create: { ...d, companyId, userId: ctx.userId, status: can(ctx, "mentorships.manage_all") ? "ACTIVE" : "PENDING" },
    update: d,
  });
  await audit({ action: existing ? "mentor.updated" : "mentor.created", companyId, actorUserId: ctx.userId, entityType: "mentor", entityId: m.id, ip: ctx.ip, userAgent: ctx.userAgent });
  return m;
}

// ───────────── disponibilidade

/** Substitui as janelas semanais. Entrada: [{ weekday, start: "08:00", end: "12:00" }]. */
export async function setAvailability(ctx: AuthContext, slots: { weekday: number; start: string; end: string }[]) {
  const m = await loadOwnMentor(ctx);
  const rows = slots.map((s) => {
    const a = hhmmToMinutes(s.start), b = hhmmToMinutes(s.end);
    if (!Number.isInteger(s.weekday) || s.weekday < 0 || s.weekday > 6) throw invalid("Dia da semana inválido.");
    if (a === null || b === null || b <= a) throw invalid(`Horário inválido: ${s.start}–${s.end}.`);
    if (b - a < m.sessionMinutes) throw invalid(`A janela ${s.start}–${s.end} é menor que a duração da sessão (${m.sessionMinutes} min).`);
    return { weekday: s.weekday, startMinute: a, endMinute: b };
  });
  for (const r of rows) {
    if (rows.some((o) => o !== r && o.weekday === r.weekday && o.startMinute < r.endMinute && r.startMinute < o.endMinute)) throw invalid("Há janelas sobrepostas no mesmo dia.");
  }
  await db.$transaction([
    db.mentorAvailability.deleteMany({ where: { mentorId: m.id } }),
    db.mentorAvailability.createMany({ data: rows.map((r) => ({ ...r, mentorId: m.id })) }),
  ]);
}

const blockSchema = z.object({
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date(),
  reason: z.string().trim().max(200).optional().transform((v) => v || null),
}).refine((d) => d.endsAt > d.startsAt, { path: ["endsAt"], message: "O fim deve ser depois do início." });

export async function addBlock(ctx: AuthContext, input: unknown) {
  const m = await loadOwnMentor(ctx);
  const raw = (input ?? {}) as Record<string, unknown>;
  const tz = await companyTz(m.companyId);
  const d = blockSchema.parse({ ...raw, startsAt: parseLocalDateTime(raw.startsAt, tz), endsAt: parseLocalDateTime(raw.endsAt, tz) });
  return db.mentorBlock.create({ data: { ...d, mentorId: m.id } });
}

export async function removeBlock(ctx: AuthContext, id: string) {
  const m = await loadOwnMentor(ctx);
  await db.mentorBlock.deleteMany({ where: { id, mentorId: m.id } });
}

// ───────────── pacotes

const reais = (v: string) => Math.round(Number(v.replace(/\./g, "").replace(",", ".")) * 100);
const packageSchema = z.object({
  title: z.string().trim().min(3, "Informe o nome do pacote.").max(120),
  description: z.string().trim().max(1000).optional().transform((v) => v || null),
  sessions: z.coerce.number().int().min(1, "Mínimo 1 sessão.").max(100),
  price: z.string().trim().min(1, "Informe o preço (0 para gratuito).").transform(reais).refine((v) => Number.isFinite(v) && v >= 0 && v <= 100_000_000, "Preço inválido."),
  validityDays: z.string().trim().optional().transform((v) => (v ? Number(v) : null)).refine((v) => v === null || (Number.isInteger(v) && v >= 1 && v <= 3650), "Validade inválida."),
});

export async function savePackage(ctx: AuthContext, id: string | null, input: unknown) {
  const m = await loadOwnMentor(ctx);
  const d = packageSchema.parse(input);
  const data = { title: d.title, description: d.description, sessions: d.sessions, priceCents: d.price, validityDays: d.validityDays };
  if (id) {
    const r = await db.mentorshipPackage.updateMany({ where: { id, mentorId: m.id }, data });
    if (!r.count) throw notFound("Pacote não encontrado.");
    await audit({ action: "mentor.package_updated", companyId: m.companyId, actorUserId: ctx.userId, entityType: "mentorship_package", entityId: id, metadata: { price: d.price, sessions: d.sessions } });
    return id;
  }
  const p = await db.mentorshipPackage.create({ data: { ...data, companyId: m.companyId, mentorId: m.id } });
  await audit({ action: "mentor.package_created", companyId: m.companyId, actorUserId: ctx.userId, entityType: "mentorship_package", entityId: p.id, metadata: { price: d.price, sessions: d.sessions } });
  return p.id;
}

export async function setPackageActive(ctx: AuthContext, id: string, active: boolean) {
  const m = await loadOwnMentor(ctx);
  await db.mentorshipPackage.updateMany({ where: { id, mentorId: m.id }, data: { active } });
}

// ───────────── administração

export async function listMentorsAdmin(ctx: AuthContext) {
  assertCan(ctx, "mentorships.manage_all");
  const mentors = await db.mentorProfile.findMany({
    where: { companyId: ctx.companyId! }, orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    include: { user: { select: { name: true, email: true } }, _count: { select: { bookings: true, groups: true } } },
  });
  const stats = await bookingStats(mentors.map((m) => m.id));
  return mentors.map((m) => ({ ...m, ...stats.get(m.id) }));
}

export async function setMentorStatus(ctx: AuthContext, id: string, status: "ACTIVE" | "INACTIVE") {
  assertCan(ctx, "mentorships.manage_all");
  const m = await db.mentorProfile.findFirst({ where: { id, companyId: ctx.companyId! } });
  if (!m) throw notFound("Mentor não encontrado.");
  await db.$transaction(async (tx) => {
    await tx.mentorProfile.update({ where: { id }, data: { status } });
    await audit({ action: status === "ACTIVE" ? "mentor.approved" : "mentor.deactivated", companyId: m.companyId, actorUserId: ctx.userId, entityType: "mentor", entityId: id, ip: ctx.ip, userAgent: ctx.userAgent }, tx);
  });
}

/** Média de avaliações reais e sessões realizadas por mentor. */
async function bookingStats(mentorIds: string[]) {
  const [rated, done] = await Promise.all([
    db.mentorshipBooking.groupBy({ by: ["mentorId"], where: { mentorId: { in: mentorIds }, rating: { not: null } }, _avg: { rating: true }, _count: { rating: true } }),
    db.mentorshipBooking.groupBy({ by: ["mentorId"], where: { mentorId: { in: mentorIds }, status: "COMPLETED" }, _count: { _all: true } }),
  ]);
  const map = new Map<string, { ratingAvg: number | null; ratingCount: number; sessionsDone: number }>();
  for (const id of mentorIds) map.set(id, { ratingAvg: null, ratingCount: 0, sessionsDone: 0 });
  for (const r of rated) Object.assign(map.get(r.mentorId)!, { ratingAvg: r._avg.rating, ratingCount: r._count.rating });
  for (const r of done) map.get(r.mentorId)!.sessionsDone = r._count._all;
  return map;
}

// ───────────── vitrine para alunos

export async function listMentors(ctx: AuthContext, q?: string) {
  if (!ctx.companyId) throw forbidden("Selecione uma empresa.");
  const where: Prisma.MentorProfileWhereInput = {
    companyId: ctx.companyId, status: "ACTIVE",
    ...(q ? { OR: [{ headline: { contains: q, mode: "insensitive" } }, { specialties: { has: q } }, { user: { name: { contains: q, mode: "insensitive" } } }] } : {}),
  };
  const mentors = await db.mentorProfile.findMany({
    where, orderBy: { createdAt: "asc" },
    include: { user: { select: { name: true } }, packages: { where: { active: true }, orderBy: { priceCents: "asc" } } },
  });
  const stats = await bookingStats(mentors.map((m) => m.id));
  return mentors.map((m) => ({ ...m, ...stats.get(m.id)! }));
}

export async function getMentor(ctx: AuthContext, id: string) {
  const m = await db.mentorProfile.findUnique({
    where: { id },
    include: {
      user: { select: { name: true } },
      packages: { where: { active: true }, orderBy: { priceCents: "asc" } },
      groups: { where: { status: "OPEN" }, include: { _count: { select: { members: { where: { status: "ACTIVE" } } } } } },
    },
  });
  if (!m || m.companyId !== ctx.companyId || (m.status !== "ACTIVE" && m.userId !== ctx.userId && !can(ctx, "mentorships.manage_all"))) throw notFound("Mentor não encontrado.");
  const reviews = await db.mentorshipBooking.findMany({
    where: { mentorId: id, rating: { not: null } }, orderBy: { ratedAt: "desc" }, take: 10,
    select: { rating: true, review: true, ratedAt: true, student: { select: { name: true } } },
  });
  const stats = (await bookingStats([id])).get(id)!;
  // Só o primeiro nome de quem avaliou (privacidade).
  return { ...m, ...stats, reviews: reviews.map((r) => ({ ...r, student: r.student.name.split(" ")[0] })) };
}

// ───────────── horários livres

export type Slot = { start: Date; end: Date };

/** Horários livres nos próximos dias, no fuso da empresa. */
export async function availableSlots(mentorId: string, days = 14, now = new Date()): Promise<Slot[]> {
  const m = await db.mentorProfile.findUnique({ where: { id: mentorId }, include: { availability: true } });
  if (!m || m.status !== "ACTIVE" || !m.availability.length) return [];
  const tz = await companyTz(m.companyId);
  const until = new Date(now.getTime() + days * 86_400_000);
  const [blocks, busy] = await Promise.all([
    db.mentorBlock.findMany({ where: { mentorId, endsAt: { gt: now }, startsAt: { lt: until } } }),
    db.mentorshipBooking.findMany({ where: { mentorId, status: { in: ["CONFIRMED", "COMPLETED"] }, endsAt: { gt: now }, startsAt: { lt: until } }, select: { startsAt: true, endsAt: true } }),
  ]);
  const groupBusy = await db.groupSession.findMany({ where: { group: { mentorId, status: { in: ["OPEN", "CLOSED"] } }, endsAt: { gt: now }, startsAt: { lt: until } }, select: { startsAt: true, endsAt: true } });
  const taken = [...blocks, ...busy, ...groupBusy];
  const earliest = now.getTime() + m.minNoticeHours * 3600_000;
  const buffer = m.bufferMinutes * 60_000;
  const out: Slot[] = [];
  for (let i = 0; i <= days; i++) {
    const p = zonedParts(new Date(now.getTime() + i * 86_400_000), tz);
    for (const w of m.availability.filter((a) => a.weekday === p.weekday)) {
      for (let t = w.startMinute; t + m.sessionMinutes <= w.endMinute; t += m.sessionMinutes + m.bufferMinutes) {
        const start = zonedToUtc(p.year, p.month, p.day, t, tz);
        const end = new Date(start.getTime() + m.sessionMinutes * 60_000);
        if (start.getTime() < earliest || start >= until) continue;
        if (taken.some((b) => b.startsAt.getTime() < end.getTime() + buffer && start.getTime() < b.endsAt.getTime() + buffer)) continue;
        out.push({ start, end });
      }
    }
  }
  return out.sort((a, b) => a.start.getTime() - b.start.getTime());
}
