import { z } from "zod";
import type { Enrollment, Lesson, LessonItem, MediaAsset, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { notify } from "@/server/notifications";
import { conflict, forbidden, invalid, notFound } from "@/lib/errors";
import { can, type AuthContext } from "@/lib/rbac/context";
import { canManageCourse, canViewCourseStudents } from "@/server/course-access";
import { emailSchema } from "@/server/validation";
import { refreshCompletion } from "@/server/completion";
import { coursePrice } from "@/lib/price";
import { accessEnded, CURRENT, currentKey, isFinished, openNewEdition } from "@/server/enrollments";

// ============================================================ matrículas

function expiresFor(accessDays: number | null, from = new Date()) {
  return accessDays ? new Date(from.getTime() + accessDays * 86_400_000) : null;
}

/** Matrícula manual pela gestão (por e-mail de um usuário já vinculado à empresa). */
export async function enrollByEmail(ctx: AuthContext, courseId: string, emailInput: unknown, opts: { renew?: boolean } = {}) {
  const course = await db.course.findUnique({ where: { id: courseId }, include: { instructors: true } });
  if (!course || course.companyId !== ctx.companyId) throw notFound("Curso não encontrado.");
  if (!can(ctx, "enrollments.manage")) throw forbidden("Você não tem permissão para matricular alunos.");
  if (course.status === "ARCHIVED") throw invalid("Curso arquivado não recebe matrículas.");
  if (course.status === "DRAFT") throw invalid("Este curso ainda é um rascunho. Ele precisa ser aprovado e publicado antes de receber alunos.");
  const email = emailSchema.parse(emailInput);
  const m = await db.membership.findFirst({ where: { companyId: course.companyId, status: "ACTIVE", user: { email } }, include: { user: true } });
  if (!m) throw invalid("Nenhum usuário ativo desta empresa com este e-mail. Cadastre a pessoa em Usuários primeiro.");
  return upsertEnrollment(ctx, course, m.userId, "MANUAL", opts.renew);
}

/**
 * Matrícula do próprio aluno em curso gratuito publicado. Cursos pagos passam pelo checkout.
 * Com renew, quem já concluiu começa uma nova edição (curso gratuito ou assinatura em dia).
 */
export async function selfEnroll(ctx: AuthContext, courseId: string, opts: { renew?: boolean } = {}) {
  if (!can(ctx, "learning.self")) throw forbidden();
  const course = await db.course.findUnique({ where: { id: courseId } });
  if (!course || course.companyId !== ctx.companyId || course.status !== "PUBLISHED" || course.isTemplate) throw notFound("Curso não encontrado.");
  const now = new Date();
  if ((course.publishAt && course.publishAt > now) || (course.closeAt && course.closeAt < now)) throw invalid("As matrículas deste curso não estão abertas.");
  if (opts.renew) {
    const cur = await db.enrollment.findUnique({ where: currentKey(ctx.userId, courseId) });
    if (cur && canRestartWithSubscription(cur)) return startNewEdition(ctx, course, cur, { source: "SUBSCRIPTION", subscriptionId: cur.subscriptionId, expiresAt: cur.expiresAt });
  }
  const price = coursePrice(course);
  if (price === null) throw invalid("O preço deste curso ainda não foi definido. Fale com a escola.");
  if (price > 0) throw invalid("Este curso é pago: finalize a compra pela página do curso.");
  return upsertEnrollment(ctx, course, ctx.userId, "SELF", opts.renew);
}

/** Assinante com acesso em dia pode refazer um curso concluído sem nova compra. */
export function canRestartWithSubscription(e: Pick<Enrollment, "status" | "source" | "completedAt" | "expiresAt">) {
  return e.source === "SUBSCRIPTION" && e.status === "COMPLETED" && !accessEnded(e);
}

async function startNewEdition(ctx: AuthContext, course: { id: string; title: string; companyId: string }, prev: Enrollment, data: Parameters<typeof openNewEdition>[2]) {
  return db.$transaction(async (tx) => {
    const row = await openNewEdition(tx, prev, data);
    if (data.source === "MANUAL") await notify(tx, course.companyId, [prev.userId], { kind: "enrollment", title: "Nova edição liberada", body: `Você pode refazer "${course.title}" desde o início.`, url: `/aprender/${course.id}` });
    await audit({ action: "enrollment.renewed", companyId: course.companyId, actorUserId: ctx.userId, entityType: "enrollment", entityId: row.id, metadata: { userId: prev.userId, courseId: course.id, source: data.source, edition: row.edition, previousId: prev.id }, ip: ctx.ip, userAgent: ctx.userAgent }, tx);
    return row;
  });
}

async function upsertEnrollment(ctx: AuthContext, course: { id: string; title: string; companyId: string; accessDays: number | null }, userId: string, source: "MANUAL" | "SELF", renew = false) {
  const existing = await db.enrollment.findUnique({ where: currentKey(userId, course.id) });
  if (existing && existing.status === "ACTIVE" && (!existing.expiresAt || existing.expiresAt > new Date())) throw conflict("Esta pessoa já está matriculada neste curso.");
  if (existing && renew && isFinished(existing)) return startNewEdition(ctx, course, existing, { source, expiresAt: expiresFor(course.accessDays) });
  if (existing?.status === "COMPLETED") throw conflict(source === "MANUAL" ? "Esta pessoa já concluiu este curso. Para ela refazer, marque a opção de nova edição." : "Você já concluiu este curso. Use a opção de refazer na página do curso.");
  const e = await db.$transaction(async (tx) => {
    const row = existing
      ? await tx.enrollment.update({ where: { id: existing.id }, data: { status: isFinished(existing) ? "COMPLETED" : "ACTIVE", source, enrolledAt: new Date(), expiresAt: expiresFor(course.accessDays), cancelledAt: null } })
      : await tx.enrollment.create({ data: { companyId: course.companyId, userId, courseId: course.id, source, expiresAt: expiresFor(course.accessDays) } });
    if (source === "MANUAL") await notify(tx, course.companyId, [userId], { kind: "enrollment", title: "Novo curso liberado", body: `Você foi matriculado em "${course.title}".`, url: `/aprender/${course.id}` });
    await audit({ action: "enrollment.created", companyId: course.companyId, actorUserId: ctx.userId, entityType: "enrollment", entityId: row.id, metadata: { userId, courseId: course.id, source }, ip: ctx.ip, userAgent: ctx.userAgent }, tx);
    return row;
  });
  return e;
}

export async function cancelEnrollment(ctx: AuthContext, enrollmentId: string) {
  if (!can(ctx, "enrollments.manage")) throw forbidden();
  const e = await db.enrollment.findUnique({ where: { id: enrollmentId } });
  if (!e || e.companyId !== ctx.companyId) throw notFound();
  if (e.archiveKey) throw invalid("Esta é uma edição anterior, guardada no histórico. Ela não dá acesso ao curso.");
  await db.$transaction(async (tx) => {
    await tx.enrollment.update({ where: { id: enrollmentId }, data: { status: "CANCELLED", cancelledAt: new Date() } });
    await audit({ action: "enrollment.cancelled", companyId: e.companyId, actorUserId: ctx.userId, entityType: "enrollment", entityId: e.id, ip: ctx.ip, userAgent: ctx.userAgent }, tx);
  });
}

export async function listCourseStudents(ctx: AuthContext, courseId: string) {
  const course = await db.course.findUnique({ where: { id: courseId }, include: { instructors: true } });
  if (!course || course.companyId !== ctx.companyId) throw notFound();
  if (!canViewCourseStudents(ctx, course)) throw forbidden();
  return db.enrollment.findMany({
    where: { courseId }, orderBy: { enrolledAt: "desc" },
    include: {
      user: { select: { id: true, name: true, email: true } },
      attempts: { where: { status: { not: "IN_PROGRESS" } }, select: { score: true, passed: true, exam: { select: { kind: true } } } },
      practicals: { orderBy: { assessedAt: "desc" }, take: 1, include: { evaluator: { select: { name: true } } } },
      attendances: { orderBy: { recordedAt: "desc" }, take: 1, include: { recordedBy: { select: { name: true } } } },
      certificate: { select: { code: true, status: true } },
    },
  });
}

// ============================================================ acesso do aluno

function isActive(e: Pick<Enrollment, "status" | "expiresAt">, now = new Date()) {
  return (e.status === "ACTIVE" || e.status === "COMPLETED") && (!e.expiresAt || e.expiresAt > now);
}

export type Availability = { available: boolean; reason?: string; releaseAt?: Date };

/** Regra de liberação de uma aula para uma matrícula. */
export function lessonAvailability(
  lesson: Pick<Lesson, "releaseType" | "releaseAt" | "releaseDays" | "prerequisiteLessonId">,
  enrollment: Pick<Enrollment, "enrolledAt">,
  completedLessonIds: Set<string>,
  prereqTitle?: string,
  now = new Date(),
): Availability {
  switch (lesson.releaseType) {
    case "DATE":
      return lesson.releaseAt && lesson.releaseAt > now ? { available: false, reason: "Liberada em data programada", releaseAt: lesson.releaseAt } : { available: true };
    case "DAYS_AFTER_ENROLL": {
      const at = new Date(enrollment.enrolledAt.getTime() + (lesson.releaseDays ?? 0) * 86_400_000);
      return at > now ? { available: false, reason: `Liberada ${lesson.releaseDays} dia(s) após a matrícula`, releaseAt: at } : { available: true };
    }
    case "AFTER_LESSON":
      return lesson.prerequisiteLessonId && !completedLessonIds.has(lesson.prerequisiteLessonId)
        ? { available: false, reason: `Conclua antes: ${prereqTitle ?? "aula anterior"}` }
        : { available: true };
    default:
      return { available: true };
  }
}

/** Visão do curso para o aluno (ou pré-visualização para quem gerencia). */
export async function getStudentCourse(ctx: AuthContext, courseId: string) {
  const course = await db.course.findUnique({
    where: { id: courseId },
    include: {
      instructors: true, owner: { select: { name: true } },
      modules: { orderBy: { position: "asc" }, include: { lessons: { orderBy: { position: "asc" }, select: { id: true, title: true, position: true, durationMinutes: true, releaseType: true, releaseAt: true, releaseDays: true, prerequisiteLessonId: true, isPreview: true } } } },
    },
  });
  if (!course || course.companyId !== ctx.companyId) throw notFound("Curso não encontrado.");
  const manager = canManageCourse(ctx, course);
  const enrollment = await db.enrollment.findUnique({ where: currentKey(ctx.userId, courseId) });
  const enrolled = !!enrollment && isActive(enrollment);
  if (!enrolled && !manager) {
    if (enrollment?.expiresAt && enrollment.expiresAt <= new Date()) throw forbidden("Seu acesso a este curso expirou.");
    throw forbidden("Você não está matriculado neste curso.");
  }
  const progress = enrollment
    ? await db.lessonProgress.findMany({ where: { enrollmentId: enrollment.id }, select: { lessonId: true, status: true } })
    : [];
  const completed = new Set(progress.filter((p) => p.status === "COMPLETED").map((p) => p.lessonId));
  const started = new Set(progress.filter((p) => p.status !== "NOT_STARTED").map((p) => p.lessonId));
  const titles = new Map(course.modules.flatMap((m) => m.lessons.map((l) => [l.id, l.title] as const)));
  const modules = course.modules.map((m) => ({
    ...m,
    lessons: m.lessons.map((l) => ({
      ...l,
      completed: completed.has(l.id),
      started: started.has(l.id),
      availability: manager && !enrolled
        ? { available: true }
        : lessonAvailability(l, enrollment!, completed, l.prerequisiteLessonId ? titles.get(l.prerequisiteLessonId) : undefined),
    })),
  }));
  const all = modules.flatMap((m) => m.lessons);
  const next = (enrollment?.lastLessonId ? all.find((l) => l.id === enrollment.lastLessonId && !l.completed) : undefined)
    ?? all.find((l) => !l.completed && l.availability.available)
    ?? all[0];
  return { course, modules, enrollment, manager, preview: manager && !enrolled, nextLessonId: next?.id ?? null };
}

type ItemWithAsset = LessonItem & { asset: (MediaAsset & { pages: { index: number; text: string }[] }) | null };

/** Abre uma aula: confere matrícula e liberação e registra o início (não a conclusão). */
export async function openLesson(ctx: AuthContext, courseId: string, lessonId: string) {
  const view = await getStudentCourse(ctx, courseId);
  const flat = view.modules.flatMap((m) => m.lessons);
  const idx = flat.findIndex((l) => l.id === lessonId);
  if (idx < 0) throw notFound("Aula não encontrada.");
  const meta = flat[idx];
  if (!meta.availability.available) throw forbidden(meta.availability.reason ?? "Aula ainda não liberada.");

  const lesson = await db.lesson.findUniqueOrThrow({
    where: { id: lessonId },
    include: { module: { select: { title: true } }, items: { orderBy: { position: "asc" }, include: { asset: { include: { pages: { orderBy: { index: "asc" }, select: { index: true, text: true } } } } } } },
  });

  let itemProgress: Record<string, { positionSeconds: number; watchedSeconds: number; lastPage: number; pagesSeen: number[]; completed: boolean }> = {};
  let lessonDone = false;
  if (view.enrollment && !view.preview) {
    const e = view.enrollment;
    const now = new Date();
    await db.lessonProgress.upsert({
      where: { enrollmentId_lessonId: { enrollmentId: e.id, lessonId } },
      create: { enrollmentId: e.id, lessonId, status: "IN_PROGRESS", startedAt: now, lastHeartbeat: now },
      update: { lastHeartbeat: now }, // tempo só conta a partir desta abertura
    });
    await db.lessonProgress.updateMany({ where: { enrollmentId: e.id, lessonId, status: "NOT_STARTED" }, data: { status: "IN_PROGRESS", startedAt: now } });
    await db.enrollment.update({ where: { id: e.id }, data: { lastLessonId: lessonId, lastAccessAt: now } });
    const ip = await db.itemProgress.findMany({ where: { enrollmentId: e.id, item: { lessonId } } });
    itemProgress = Object.fromEntries(ip.map((p) => [p.itemId, p]));
    lessonDone = (await db.lessonProgress.findUnique({ where: { enrollmentId_lessonId: { enrollmentId: e.id, lessonId } } }))?.status === "COMPLETED";
  }
  return {
    ...view,
    lesson: lesson as typeof lesson & { items: ItemWithAsset[] },
    prevId: flat[idx - 1]?.id ?? null,
    nextId: flat[idx + 1]?.id ?? null,
    nextAvailable: flat[idx + 1]?.availability.available ?? false,
    itemProgress,
    lessonDone,
  };
}

// ============================================================ progresso

const MAX_HEARTBEAT_GAP = 60; // segundos creditados no máximo por batimento
const MAX_SPEED = 2;          // velocidade máxima do player

async function loadItemForStudent(ctx: AuthContext, itemId: string) {
  const item = await db.lessonItem.findUnique({ where: { id: itemId }, include: { lesson: { select: { id: true, courseId: true } }, asset: true } });
  if (!item) throw notFound();
  const e = await db.enrollment.findUnique({ where: currentKey(ctx.userId, item.lesson.courseId) });
  if (!e || e.companyId !== ctx.companyId || !isActive(e)) throw forbidden("Matrícula inválida ou expirada.");
  const lp = await db.lessonProgress.findUnique({ where: { enrollmentId_lessonId: { enrollmentId: e.id, lessonId: item.lessonId } } });
  if (!lp) throw forbidden("Abra a aula antes de registrar progresso.");
  return { item, enrollment: e, lessonProgress: lp };
}

/**
 * Batimento do player (a cada ~15 s). O servidor só credita tempo efetivamente
 * decorrido: saltos maiores que o tempo real × velocidade máxima não contam
 * como assistidos e são registrados como inconsistência.
 */
export async function recordProgress(ctx: AuthContext, input: unknown) {
  const d = z.object({
    itemId: z.string().min(1),
    position: z.number().min(0).max(100_000).optional(),  // segundos do vídeo/áudio
    page: z.number().int().min(1).max(5000).optional(),     // página do PDF/apresentação
    playing: z.boolean().optional(),
  }).parse(input);
  const { item, enrollment, lessonProgress } = await loadItemForStudent(ctx, d.itemId);
  const now = new Date();
  const prev = await db.itemProgress.findUnique({ where: { enrollmentId_itemId: { enrollmentId: enrollment.id, itemId: item.id } } });
  const elapsed = prev ? Math.max(0, (now.getTime() - prev.updatedAt.getTime()) / 1000) : 0;
  let flagged = false;
  const data: Prisma.ItemProgressUncheckedCreateInput = { enrollmentId: enrollment.id, itemId: item.id };
  let watched = prev?.watchedSeconds ?? 0;
  let pagesSeen = prev?.pagesSeen ?? [];
  let completed = prev?.completed ?? false;

  if (d.position !== undefined && (item.type === "VIDEO" || item.type === "AUDIO")) {
    const duration = item.asset?.durationSeconds ?? null;
    const pos = duration ? Math.min(d.position, duration) : d.position;
    const delta = pos - (prev?.positionSeconds ?? 0);
    if (prev && delta > 0 && d.playing !== false) {
      const allowed = Math.min(elapsed, MAX_HEARTBEAT_GAP) * MAX_SPEED + 3;
      if (delta <= allowed) watched += delta;
      else flagged = true; // avanço acima do possível: não conta como assistido
    }
    data.positionSeconds = Math.floor(pos);
    if (duration) watched = Math.min(watched, duration);
    data.watchedSeconds = Math.floor(watched);
    if (!completed && duration && watched >= (duration * item.minWatchPercent) / 100) completed = true;
  }
  if (d.page !== undefined && (item.type === "PDF" || item.type === "PRESENTATION")) {
    const total = item.asset?.pageCount ?? 0;
    if (total && d.page <= total) {
      pagesSeen = [...new Set([...pagesSeen, d.page])].sort((a, b) => a - b);
      data.lastPage = d.page;
      data.pagesSeen = pagesSeen;
      if (!completed && pagesSeen.length >= total) completed = true;
    }
  }
  data.completed = completed;
  if (completed && !prev?.completed) data.completedAt = now;

  const { id: _a, enrollmentId: _b, itemId: _c, ...upd } = data;
  void _a; void _b; void _c;
  await db.itemProgress.upsert({ where: { enrollmentId_itemId: { enrollmentId: enrollment.id, itemId: item.id } }, create: data, update: upd });

  // tempo de estudo: só o tempo real decorrido entre batimentos, com teto
  const lpElapsed = lessonProgress.lastHeartbeat ? (now.getTime() - lessonProgress.lastHeartbeat.getTime()) / 1000 : 0;
  const credit = Math.floor(Math.min(Math.max(lpElapsed, 0), MAX_HEARTBEAT_GAP));
  await db.lessonProgress.update({ where: { id: lessonProgress.id }, data: { secondsSpent: { increment: credit }, lastHeartbeat: now } });
  await db.enrollment.update({ where: { id: enrollment.id }, data: { secondsStudied: { increment: credit }, lastAccessAt: now, ...(flagged ? { flaggedEvents: { increment: 1 } } : {}) } });

  const lessonCompleted = completed ? await maybeCompleteLesson(enrollment.id, item.lessonId) : false;
  return { completed, lessonCompleted, watchedSeconds: Math.floor(watched), pagesSeen: pagesSeen.length, flagged };
}

/**
 * Confirmação explícita de conteúdos sem rastreamento automático (texto, link,
 * imagem, arquivo, vídeo externo). Exige tempo mínimo na aula.
 */
export async function confirmItem(ctx: AuthContext, itemId: string) {
  const { item, enrollment, lessonProgress } = await loadItemForStudent(ctx, itemId);
  if (["VIDEO", "AUDIO", "PDF", "PRESENTATION"].includes(item.type) && item.asset) {
    throw invalid("Este conteúdo é concluído automaticamente ao assistir ou visualizar todas as páginas.");
  }
  const sinceStart = lessonProgress.startedAt ? (Date.now() - lessonProgress.startedAt.getTime()) / 1000 : 0;
  if (sinceStart < 10) throw invalid("Dedique um tempo ao conteúdo antes de marcá-lo como concluído.");
  await db.itemProgress.upsert({
    where: { enrollmentId_itemId: { enrollmentId: enrollment.id, itemId } },
    create: { enrollmentId: enrollment.id, itemId, completed: true, completedAt: new Date() },
    update: { completed: true, completedAt: new Date() },
  });
  const lessonCompleted = await maybeCompleteLesson(enrollment.id, item.lessonId);
  return { lessonCompleted };
}

/** A aula conclui quando todos os conteúdos obrigatórios estão concluídos. */
async function maybeCompleteLesson(enrollmentId: string, lessonId: string) {
  const items = await db.lessonItem.findMany({ where: { lessonId, required: true }, select: { id: true } });
  const done = await db.itemProgress.count({ where: { enrollmentId, itemId: { in: items.map((i) => i.id) }, completed: true } });
  if (done < items.length) return false;
  const r = await db.lessonProgress.updateMany({ where: { enrollmentId, lessonId, status: { not: "COMPLETED" } }, data: { status: "COMPLETED", completedAt: new Date() } });
  if (r.count) await recomputeEnrollment(enrollmentId);
  return true;
}

export async function recomputeEnrollment(enrollmentId: string) {
  const e = await db.enrollment.findUniqueOrThrow({ where: { id: enrollmentId }, select: { courseId: true } });
  const total = await db.lesson.count({ where: { courseId: e.courseId } });
  const done = await db.lessonProgress.count({ where: { enrollmentId, status: "COMPLETED", lesson: { courseId: e.courseId } } });
  const percent = total ? Math.floor((done / total) * 100) : 0;
  await db.enrollment.update({ where: { id: enrollmentId }, data: { progressPercent: percent } });
  // Conclusão = conteúdo 100% + provas finais aprovadas + avaliação prática (quando exigida).
  await refreshCompletion(enrollmentId);
}

// ============================================================ painel do aluno

export async function myLearning(ctx: AuthContext) {
  const rows = await db.enrollment.findMany({
    where: { userId: ctx.userId, ...CURRENT, companyId: ctx.companyId ?? undefined, status: { in: ["ACTIVE", "COMPLETED"] } },
    orderBy: [{ lastAccessAt: { sort: "desc", nulls: "last" } }, { enrolledAt: "desc" }],
    include: { course: { select: { id: true, title: true, coverAssetId: true, coverKey: true, coverVersion: true, workloadMinutes: true, modality: true, _count: { select: { lessons: true } } } } },
  });
  const now = new Date();
  const list = rows.map((r) => ({ ...r, expired: !!r.expiresAt && r.expiresAt <= now }));
  const last = list.find((r) => !r.expired && r.status === "ACTIVE" && r.lastLessonId);
  const lastLesson = last?.lastLessonId ? await db.lesson.findUnique({ where: { id: last.lastLessonId }, select: { id: true, title: true } }) : null;
  return {
    list,
    inProgress: list.filter((r) => r.status === "ACTIVE" && !r.expired),
    completed: list.filter((r) => r.status === "COMPLETED"),
    secondsStudied: list.reduce((s, r) => s + r.secondsStudied, 0),
    continueAt: last && lastLesson ? { courseId: last.courseId, lessonId: lastLesson.id, lessonTitle: lastLesson.title, courseTitle: last.course.title } : null,
    expiringSoon: list.filter((r) => r.expiresAt && !r.expired && r.expiresAt.getTime() - now.getTime() < 15 * 86_400_000),
    certificates: await db.certificate.count({ where: { userId: ctx.userId, status: "VALID" } }),
    certificatesExpiring: await db.certificate.count({ where: { userId: ctx.userId, status: "VALID", expiresAt: { gte: now, lte: new Date(now.getTime() + 60 * 86_400_000) } } }),
  };
}

/** Cursos publicados da empresa que o aluno pode ver no catálogo interno. */
export async function catalog(ctx: AuthContext) {
  const now = new Date();
  const [courses, mine] = await Promise.all([
    db.course.findMany({
      where: { companyId: ctx.companyId!, status: "PUBLISHED", isTemplate: false, OR: [{ publishAt: null }, { publishAt: { lte: now } }] },
      orderBy: { title: "asc" },
      include: { category: { select: { name: true } }, owner: { select: { name: true } }, _count: { select: { lessons: true } } },
    }),
    db.enrollment.findMany({ where: { userId: ctx.userId, ...CURRENT, status: { in: ["ACTIVE", "COMPLETED"] } }, select: { courseId: true } }),
  ]);
  const enrolled = new Set(mine.map((m) => m.courseId));
  return courses.map((c) => ({ ...c, enrolled: enrolled.has(c.id), open: !c.closeAt || c.closeAt > now }));
}
