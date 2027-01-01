import { syncPlansForCourse } from "@/server/subscriptions";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { conflict, forbidden, invalid, notFound } from "@/lib/errors";
import { assertCan, can, type AuthContext } from "@/lib/rbac/context";
import { canManageCourse, loadManagedCourse } from "@/server/course-access";
import { assertLimit } from "@/server/saas/limits";
import { notify } from "@/server/notifications";
import { storage } from "@/lib/storage";
import { removeImageFile } from "@/server/sales-images";
import { parseLocalDateTime } from "@/lib/tz";

export const MODALITIES = {
  ONLINE: "Curso online", PRESENCIAL: "Curso presencial", HIBRIDO: "Curso híbrido", GRAVADO: "Curso gravado",
  AO_VIVO: "Curso ao vivo", ASSINATURA: "Curso por assinatura", MENTORIA: "Mentoria", CORPORATIVO: "Treinamento corporativo",
  RECICLAGEM: "Reciclagem profissional", APERFEICOAMENTO: "Aperfeiçoamento", WORKSHOP: "Workshop", PALESTRA: "Palestra",
} as const;
export const LEVELS = { INICIANTE: "Iniciante", INTERMEDIARIO: "Intermediário", AVANCADO: "Avançado" } as const;
export const COURSE_STATUS = { DRAFT: "Rascunho", PUBLISHED: "Publicado", ARCHIVED: "Arquivado" } as const;

export function slugify(v: string) {
  return v.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70) || "curso";
}

const text = (max: number) => z.string().trim().max(max).optional().transform((v) => v || null);
const intOpt = (min: number, max: number) =>
  z.string().trim().optional().transform((v) => (v ? Number(v.replace(",", ".")) : null))
    .refine((v) => v === null || (Number.isInteger(v) && v >= min && v <= max), `Use um número inteiro entre ${min} e ${max}.`);
const moneyCents = z.string().trim().optional()
  .transform((v) => (v ? Math.round(Number(v.replace(/\./g, "").replace(",", ".")) * 100) : null))
  .refine((v) => v === null || (Number.isFinite(v) && v >= 0 && v <= 100_000_000), "Valor inválido.");
const dateOpt = z.string().trim().optional().transform((v) => (v ? new Date(v) : null))
  .refine((d) => d === null || !isNaN(d.getTime()), "Data inválida.");

export const courseSchema = z.object({
  title: z.string().trim().min(3, "Informe o nome do curso.").max(160),
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{2,20}$/, "Código: 2 a 20 caracteres (letras, números, hífen)."),
  subtitle: text(200),
  description: text(10000),
  objectives: text(5000),
  targetAudience: text(2000),
  prerequisitesText: text(2000),
  syllabus: text(20000),
  workloadHours: z.string().trim().optional().transform((v) => (v ? Number(v.replace(",", ".")) : 0))
    .refine((v) => Number.isFinite(v) && v >= 0 && v <= 5000, "Carga horária inválida."),
  modality: z.enum(Object.keys(MODALITIES) as [keyof typeof MODALITIES]),
  level: z.enum(Object.keys(LEVELS) as [keyof typeof LEVELS]),
  categoryId: z.string().trim().optional().transform((v) => v || null),
  ownerId: z.string().trim().optional().transform((v) => v || null),
  introVideoUrl: z.string().trim().optional().transform((v) => v || null)
    .refine((v) => v === null || /^https:\/\//.test(v), "Use um link https."),
  price: moneyCents,
  promoPrice: moneyCents,
  accessDays: intOpt(1, 3650),
  publishAt: dateOpt,
  closeAt: dateOpt,
  offerEndsAt: dateOpt,
  minGrade: intOpt(0, 100),
  minAttendance: intOpt(0, 100),
  requiresPractical: z.string().optional().transform((v) => v === "on"),
  certificateEnabled: z.string().optional().transform((v) => v === "on"),
  certificateValidityMonths: intOpt(1, 240),
  isTemplate: z.string().optional().transform((v) => v === "on"),
}).refine((d) => d.promoPrice === null || d.price === null || d.promoPrice < d.price, { path: ["promoPrice"], message: "O preço promocional deve ser menor que o preço." })
  .refine((d) => d.promoPrice === null || d.price !== null, { path: ["promoPrice"], message: "Informe o preço antes do promocional." })
  .refine((d) => !d.publishAt || !d.closeAt || d.closeAt > d.publishAt, { path: ["closeAt"], message: "O encerramento deve ser depois da publicação." });

async function resolveOwner(ctx: AuthContext, ownerId: string | null) {
  // Quem só gerencia os próprios cursos é sempre o responsável.
  if (!can(ctx, "courses.manage_all")) return ctx.userId;
  if (!ownerId) return ctx.userId;
  const m = await db.membership.findFirst({ where: { userId: ownerId, companyId: ctx.companyId!, status: "ACTIVE" } });
  if (!m) throw invalid("O professor responsável precisa estar vinculado à empresa.");
  return ownerId;
}

async function validCategory(ctx: AuthContext, categoryId: string | null) {
  if (!categoryId) return null;
  const c = await db.category.findFirst({ where: { id: categoryId, companyId: ctx.companyId! } });
  if (!c) throw invalid("Categoria inválida.");
  return c.id;
}

function toData(d: z.infer<typeof courseSchema>) {
  return {
    title: d.title, code: d.code, subtitle: d.subtitle, description: d.description, objectives: d.objectives,
    targetAudience: d.targetAudience, prerequisitesText: d.prerequisitesText, syllabus: d.syllabus,
    workloadMinutes: Math.round(d.workloadHours * 60), modality: d.modality, level: d.level,
    introVideoUrl: d.introVideoUrl, priceCents: d.price, promoPriceCents: d.promoPrice, accessDays: d.accessDays,
    publishAt: d.publishAt, closeAt: d.closeAt, offerEndsAt: d.offerEndsAt, minGrade: d.minGrade, minAttendance: d.minAttendance,
    requiresPractical: d.requiresPractical, certificateEnabled: d.certificateEnabled, certificateValidityMonths: d.certificateValidityMonths, isTemplate: d.isTemplate,
  };
}

function dup(e: unknown): never {
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw conflict("Já existe um curso com este código nesta empresa.");
  throw e;
}

async function uniqueSlug(companyId: string, base: string, exceptId?: string) {
  let slug = slugify(base), i = 2;
  while (await db.course.findFirst({ where: { companyId, slug, ...(exceptId ? { id: { not: exceptId } } : {}) } })) slug = `${slugify(base)}-${i++}`;
  return slug;
}

export async function listCourses(ctx: AuthContext, opts: { q?: string; status?: string } = {}) {
  if (!can(ctx, "courses.manage_all") && !can(ctx, "courses.manage_own") && !can(ctx, "courses.read")) throw forbidden();
  const own = !can(ctx, "courses.manage_all") && !can(ctx, "courses.read");
  const where: Prisma.CourseWhereInput = {
    companyId: ctx.companyId!,
    ...(own ? { OR: [{ ownerId: ctx.userId }, { instructors: { some: { userId: ctx.userId } } }] } : {}),
    ...(opts.status && opts.status in { DRAFT: 1, PUBLISHED: 1, ARCHIVED: 1 } ? { status: opts.status as "DRAFT" } : {}),
    ...(opts.q ? { OR: [{ title: { contains: opts.q, mode: "insensitive" } }, { code: { contains: opts.q.toUpperCase() } }] } : {}),
  };
  const rows = await db.course.findMany({
    where, orderBy: { updatedAt: "desc" },
    include: { owner: { select: { name: true } }, category: { select: { name: true } }, instructors: true, _count: { select: { lessons: true, enrollments: true } } },
  });
  return rows.map((c) => ({ ...c, canManage: canManageCourse(ctx, c) }));
}

/** Campos datetime-local ("2026-12-10T19:00") são lidos no fuso da empresa, não no do servidor. */
async function inCompanyTz(companyId: string, input: unknown) {
  const raw = { ...((input ?? {}) as Record<string, unknown>) };
  const tz = (await db.company.findUnique({ where: { id: companyId }, select: { timezone: true } }))?.timezone ?? "America/Sao_Paulo";
  for (const k of ["publishAt", "closeAt", "offerEndsAt"]) {
    const v = typeof raw[k] === "string" ? (raw[k] as string).trim() : "";
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) raw[k] = parseLocalDateTime(v, tz).toISOString();
  }
  return raw;
}

export async function createCourse(ctx: AuthContext, input: unknown) {
  if (!can(ctx, "courses.manage_all") && !can(ctx, "courses.manage_own")) throw forbidden();
  const d = courseSchema.parse(await inCompanyTz(ctx.companyId!, input));
  const companyId = ctx.companyId!;
  const ownerId = await resolveOwner(ctx, d.ownerId);
  const categoryId = await validCategory(ctx, d.categoryId);
  try {
    return await db.$transaction(async (tx) => {
      await assertLimit(companyId, "courses", 1, tx);
      const c = await tx.course.create({
        data: { ...toData(d), companyId, ownerId, categoryId, slug: await uniqueSlug(companyId, d.title), status: "DRAFT",
          modules: { create: { title: "Módulo 1", position: 1 } } },
      });
      await audit({ action: "course.created", companyId, actorUserId: ctx.userId, entityType: "course", entityId: c.id, metadata: { code: c.code }, ip: ctx.ip, userAgent: ctx.userAgent }, tx);
      return c;
    });
  } catch (e) { dup(e); }
}

export async function getCourseForEdit(ctx: AuthContext, id: string) {
  await loadManagedCourse(ctx, id);
  return db.course.findUniqueOrThrow({
    where: { id },
    include: { instructors: { include: { user: { select: { id: true, name: true } } } }, owner: { select: { id: true, name: true } } },
  });
}

/** O que a aprovação cobre: em curso publicado, só quem aprova pode mudar. */
const APPROVED_FIELDS = ["title", "modality", "workloadMinutes", "syllabus", "minGrade", "minAttendance", "requiresPractical", "certificateEnabled", "certificateValidityMonths"] as const;

export async function updateCourse(ctx: AuthContext, id: string, input: unknown) {
  const course = await loadManagedCourse(ctx, id);
  const d = courseSchema.parse(await inCompanyTz(course.companyId, input));
  const data = toData(d);
  if (course.status === "PUBLISHED" && !can(ctx, "courses.approve")) {
    const changed = APPROVED_FIELDS.filter((k) => (course[k] ?? null) !== (data[k] ?? null));
    if (changed.length) throw invalid("Nome, modalidade, carga horária, conteúdo programático e critérios de conclusão ou certificado foram aprovados na publicação. Para mudar, volte o curso para rascunho e envie de novo para aprovação.");
  }
  const ownerId = can(ctx, "courses.manage_all") ? await resolveOwner(ctx, d.ownerId) : course.ownerId;
  const categoryId = await validCategory(ctx, d.categoryId);
  try {
    await db.$transaction(async (tx) => {
      await tx.course.update({ where: { id }, data: { ...data, ownerId, categoryId, slug: course.title === d.title ? undefined : await uniqueSlug(course.companyId, d.title, id) } });
      await audit({ action: "course.updated", companyId: course.companyId, actorUserId: ctx.userId, entityType: "course", entityId: id, ip: ctx.ip, userAgent: ctx.userAgent }, tx);
    });
  } catch (e) { dup(e); }
}

/** Condições para enviar à aprovação ou publicar. Preço em branco é permitido: o curso aparece como "a definir" e não vende. */
async function assertReadyToPublish(course: { id: string; modality: string; minAttendance: number | null }) {
  const lessons = await db.lesson.findMany({ where: { courseId: course.id }, include: { items: true } });
  if (lessons.length === 0) throw invalid("Adicione pelo menos uma aula antes de publicar.");
  const empty = lessons.filter((l) => l.items.length === 0);
  if (empty.length) throw invalid(`Há ${empty.length} aula(s) sem conteúdo. Complete ou remova antes de publicar.`);
  const processing = await db.lessonItem.count({ where: { lesson: { courseId: course.id }, asset: { status: { in: ["UPLOADING", "PROCESSING", "FAILED"] } } } });
  if (processing) throw invalid("Há arquivos ainda em processamento ou com falha. Aguarde ou substitua antes de publicar.");
  if ((course.modality === "PRESENCIAL" || course.modality === "HIBRIDO") && course.minAttendance === null) throw invalid("Curso presencial ou híbrido precisa da frequência mínima. Preencha em Dados do curso, em Critérios de conclusão.");
}

/** Quem monta o curso pede a publicação; quem tem a permissão de aprovar decide. */
export async function requestApproval(ctx: AuthContext, id: string) {
  const course = await loadManagedCourse(ctx, id);
  if (course.status === "PUBLISHED") throw invalid("Este curso já está publicado.");
  if (course.reviewRequestedAt) throw conflict("Este curso já está aguardando aprovação.");
  await assertReadyToPublish(course);
  const approvers = await db.membership.findMany({ where: { companyId: course.companyId, status: "ACTIVE", userId: { not: ctx.userId }, user: { status: "ACTIVE" }, role: { permissions: { has: "courses.approve" } } }, select: { userId: true } });
  await db.$transaction(async (tx) => {
    await tx.course.update({ where: { id }, data: { reviewRequestedAt: new Date(), reviewRequestedById: ctx.userId, reviewNote: null } });
    await notify(tx, course.companyId, approvers.map((a) => a.userId), { title: "Curso aguardando aprovação", body: `"${course.title}" foi enviado para aprovação.`, url: `/painel/cursos/${id}` });
    await audit({ action: "course.review_requested", companyId: course.companyId, actorUserId: ctx.userId, entityType: "course", entityId: id, ip: ctx.ip, userAgent: ctx.userAgent }, tx);
  });
}

export async function returnForChanges(ctx: AuthContext, id: string, noteInput: unknown) {
  assertCan(ctx, "courses.approve");
  const course = await loadManagedCourse(ctx, id);
  const note = z.string().trim().min(5, "Explique o que precisa mudar (mínimo 5 caracteres).").max(1000).parse(noteInput);
  if (!course.reviewRequestedAt) throw invalid("Este curso não está aguardando aprovação.");
  const requester = course.reviewRequestedById;
  await db.$transaction(async (tx) => {
    await tx.course.update({ where: { id }, data: { reviewRequestedAt: null, reviewRequestedById: null, reviewNote: note } });
    if (requester && requester !== ctx.userId) await notify(tx, course.companyId, [requester], { title: "Curso devolvido para ajustes", body: `"${course.title}": ${note}`, url: `/painel/cursos/${id}` });
    await audit({ action: "course.review_returned", companyId: course.companyId, actorUserId: ctx.userId, entityType: "course", entityId: id, metadata: { note, requestedById: requester }, ip: ctx.ip, userAgent: ctx.userAgent }, tx);
  });
}

/** Publicar é um ato de aprovação: exige a permissão própria e registra quem aprovou e quando. */
export async function setCourseStatus(ctx: AuthContext, id: string, status: "DRAFT" | "PUBLISHED" | "ARCHIVED") {
  const course = await loadManagedCourse(ctx, id);
  const publishing = status === "PUBLISHED" && course.status !== "PUBLISHED";
  if (status === "PUBLISHED") {
    if (!can(ctx, "courses.approve")) throw forbidden("A publicação precisa ser aprovada. Use Enviar para aprovação.");
    await assertReadyToPublish(course);
  }
  const requester = course.reviewRequestedById;
  await db.$transaction(async (tx) => {
    if (course.status === "ARCHIVED" && status !== "ARCHIVED" && !course.isTemplate) await assertLimit(course.companyId, "courses", 1, tx);
    await tx.course.update({
      where: { id },
      data: {
        status,
        ...(publishing ? { approvedAt: new Date(), approvedById: ctx.userId } : {}),
        ...(status === "DRAFT" ? { approvedAt: null, approvedById: null } : {}),
        ...(status !== "DRAFT" ? { reviewRequestedAt: null, reviewRequestedById: null, reviewNote: null } : {}),
      },
    });
    if (publishing && requester && requester !== ctx.userId) await notify(tx, course.companyId, [requester], { title: "Curso aprovado e publicado", body: `"${course.title}" já está no catálogo.`, url: `/painel/cursos/${id}` });
    // selfApproved: quem aprovou é o próprio responsável pelo curso (permitido, mas fica registrado).
    const metadata = publishing ? { requestedById: requester, selfApproved: course.ownerId === ctx.userId, modality: course.modality, workloadMinutes: course.workloadMinutes, minGrade: course.minGrade, minAttendance: course.minAttendance, requiresPractical: course.requiresPractical, certificateEnabled: course.certificateEnabled, priceCents: course.priceCents } : undefined;
    await audit({ action: `course.${status.toLowerCase()}`, companyId: course.companyId, actorUserId: ctx.userId, entityType: "course", entityId: id, metadata, ip: ctx.ip, userAgent: ctx.userAgent }, tx);
  });
  // Curso novo no catálogo entra para quem assina o clube (plano com todos os cursos).
  if (status === "PUBLISHED" && !course.isTemplate) await syncPlansForCourse(course.companyId, course.id);
}

/** Situação da aprovação para a tela do curso. */
export async function approvalInfo(course: { reviewRequestedAt: Date | null; reviewRequestedById: string | null; reviewNote: string | null; approvedAt: Date | null; approvedById: string | null }) {
  const ids = [course.reviewRequestedById, course.approvedById].filter((x): x is string => !!x);
  const users = ids.length ? await db.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
  const name = (id: string | null) => users.find((u) => u.id === id)?.name ?? null;
  return { requestedAt: course.reviewRequestedAt, requestedBy: name(course.reviewRequestedById), note: course.reviewNote, approvedAt: course.approvedAt, approvedBy: name(course.approvedById) };
}

/** Duplica o curso com módulos, aulas e conteúdos (arquivos são reaproveitados, não copiados). */
export async function duplicateCourse(ctx: AuthContext, id: string) {
  const course = await loadManagedCourse(ctx, id);
  const full = await db.course.findUniqueOrThrow({
    where: { id }, include: { modules: { orderBy: { position: "asc" }, include: { lessons: { orderBy: { position: "asc" }, include: { items: { orderBy: { position: "asc" } } } } } } },
  });
  // A cópia ganha o próprio arquivo de capa: trocar ou remover a capa de um curso não afeta o outro.
  let coverKey: string | null = null;
  const cover = full.coverKey ? await storage.get(full.coverKey) : null;
  if (cover) {
    coverKey = `companies/${full.companyId}/imagens/curso-copia-${randomUUID()}${path.extname(full.coverKey!)}`;
    await storage.put(coverKey, cover);
  }
  let code = `${full.code}-C`.slice(0, 20), n = 2;
  while (await db.course.findFirst({ where: { companyId: full.companyId, code } })) code = `${full.code.slice(0, 16)}-C${n++}`;
  return db.$transaction(async (tx) => {
    await assertLimit(full.companyId, "courses", 1, tx);
    const { id: _id, createdAt: _c, updatedAt: _u, modules, ...rest } = full;
    void _id; void _c; void _u;
    const copy = await tx.course.create({
      data: { ...rest, coverKey, coverVersion: coverKey ? 1 : 0, code, title: `${full.title} (cópia)`, slug: await uniqueSlug(full.companyId, `${full.title} copia`), status: "DRAFT", isTemplate: false,
        reviewRequestedAt: null, reviewRequestedById: null, reviewNote: null, approvedAt: null, approvedById: null,
        ownerId: can(ctx, "courses.manage_all") ? full.ownerId : ctx.userId },
    });
    const lessonMap = new Map<string, string>();
    const prereqs: { newId: string; oldPrereq: string }[] = [];
    for (const m of modules) {
      const nm = await tx.module.create({ data: { courseId: copy.id, title: m.title, description: m.description, position: m.position } });
      for (const l of m.lessons) {
        const nl = await tx.lesson.create({
          data: {
            courseId: copy.id, moduleId: nm.id, title: l.title, summary: l.summary, position: l.position, durationMinutes: l.durationMinutes,
            isPreview: l.isPreview, releaseType: l.releaseType, releaseAt: l.releaseAt, releaseDays: l.releaseDays,
            items: { create: l.items.map((i) => ({ position: i.position, type: i.type, title: i.title, body: i.body, url: i.url, assetId: i.assetId, allowDownload: i.allowDownload, required: i.required, minWatchPercent: i.minWatchPercent })) },
          },
        });
        lessonMap.set(l.id, nl.id);
        if (l.prerequisiteLessonId) prereqs.push({ newId: nl.id, oldPrereq: l.prerequisiteLessonId });
      }
    }
    for (const p of prereqs) {
      const target = lessonMap.get(p.oldPrereq);
      if (target) await tx.lesson.update({ where: { id: p.newId }, data: { prerequisiteLessonId: target } });
    }
    await audit({ action: "course.duplicated", companyId: course.companyId, actorUserId: ctx.userId, entityType: "course", entityId: copy.id, metadata: { from: id }, ip: ctx.ip, userAgent: ctx.userAgent }, tx);
    return copy;
  }, { timeout: 30_000 });
}

export async function deleteCourse(ctx: AuthContext, id: string) {
  const course = await loadManagedCourse(ctx, id);
  const enrollments = await db.enrollment.count({ where: { courseId: id } });
  if (enrollments) throw conflict("Este curso tem matrículas. Arquive em vez de excluir, para preservar o histórico dos alunos.");
  await db.$transaction(async (tx) => {
    await tx.course.delete({ where: { id } });
    await audit({ action: "course.deleted", companyId: course.companyId, actorUserId: ctx.userId, entityType: "course", entityId: id, metadata: { code: course.code }, ip: ctx.ip, userAgent: ctx.userAgent }, tx);
  });
  for (const key of [course.coverKey, course.bannerKey]) if (key) await removeImageFile(key);
}

export async function setInstructors(ctx: AuthContext, id: string, userIds: string[]) {
  const course = await loadManagedCourse(ctx, id);
  const valid = await db.membership.findMany({ where: { companyId: course.companyId, userId: { in: userIds }, status: "ACTIVE" }, select: { userId: true } });
  const ids = valid.map((v) => v.userId).filter((u) => u !== course.ownerId);
  await db.$transaction([
    db.courseInstructor.deleteMany({ where: { courseId: id } }),
    db.courseInstructor.createMany({ data: ids.map((userId) => ({ courseId: id, userId })) }),
  ]);
  await audit({ action: "course.updated", companyId: course.companyId, actorUserId: ctx.userId, entityType: "course", entityId: id, metadata: { instructors: ids }, ip: ctx.ip, userAgent: ctx.userAgent });
}

/** Pessoas que podem ser professor responsável ou instrutor (cargos com permissão de cursos). */
export async function listTeachers(ctx: AuthContext) {
  const ms = await db.membership.findMany({
    where: { companyId: ctx.companyId!, status: "ACTIVE", role: { permissions: { hasSome: ["courses.manage_own", "courses.manage_all"] } } },
    include: { user: { select: { id: true, name: true } } },
    orderBy: { user: { name: "asc" } },
  });
  return ms.map((m) => m.user);
}

// ------------------------------------------------------------ categorias

export async function listCategories(companyId: string) {
  return db.category.findMany({ where: { companyId }, orderBy: [{ position: "asc" }, { name: "asc" }], include: { _count: { select: { courses: true } } } });
}

export async function createCategory(ctx: AuthContext, input: unknown) {
  assertCan(ctx, "categories.manage");
  const { name, parentId } = z.object({ name: z.string().trim().min(2).max(80), parentId: z.string().optional().transform((v) => v || null) }).parse(input);
  if (parentId && !(await db.category.findFirst({ where: { id: parentId, companyId: ctx.companyId! } }))) throw invalid("Categoria pai inválida.");
  let slug = slugify(name), i = 2;
  while (await db.category.findFirst({ where: { companyId: ctx.companyId!, slug } })) slug = `${slugify(name)}-${i++}`;
  const max = await db.category.aggregate({ where: { companyId: ctx.companyId! }, _max: { position: true } });
  const c = await db.category.create({ data: { companyId: ctx.companyId!, name, slug, parentId, position: (max._max.position ?? 0) + 1 } });
  await audit({ action: "category.created", companyId: ctx.companyId, actorUserId: ctx.userId, entityType: "category", entityId: c.id, metadata: { name } });
  return c;
}

export async function renameCategory(ctx: AuthContext, id: string, name: string) {
  assertCan(ctx, "categories.manage");
  const n = z.string().trim().min(2).max(80).parse(name);
  const r = await db.category.updateMany({ where: { id, companyId: ctx.companyId! }, data: { name: n } });
  if (!r.count) throw notFound();
}

export async function deleteCategory(ctx: AuthContext, id: string) {
  assertCan(ctx, "categories.manage");
  const c = await db.category.findFirst({ where: { id, companyId: ctx.companyId! } });
  if (!c) throw notFound();
  await db.category.delete({ where: { id } });
  await audit({ action: "category.deleted", companyId: ctx.companyId, actorUserId: ctx.userId, entityType: "category", entityId: id, metadata: { name: c.name } });
}

export { DEFAULT_CATEGORIES } from "@/lib/default-categories";
