import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { invalid, notFound } from "@/lib/errors";
import type { AuthContext } from "@/lib/rbac/context";
import { loadManagedCourse, loadManagedLesson } from "@/server/course-access";
import { parseEmbedUrl } from "@/lib/embed";

export async function getCourseOutline(courseId: string) {
  return db.module.findMany({
    where: { courseId }, orderBy: { position: "asc" },
    include: { lessons: { orderBy: { position: "asc" }, include: { items: { select: { id: true, type: true, asset: { select: { status: true } } }, orderBy: { position: "asc" } } } } },
  });
}

// ------------------------------------------------------------ módulos

export async function addModule(ctx: AuthContext, courseId: string, title: string) {
  await loadManagedCourse(ctx, courseId);
  const t = z.string().trim().min(2, "Informe o título do módulo.").max(160).parse(title);
  const max = await db.module.aggregate({ where: { courseId }, _max: { position: true } });
  return db.module.create({ data: { courseId, title: t, position: (max._max.position ?? 0) + 1 } });
}

export async function updateModule(ctx: AuthContext, moduleId: string, input: { title: unknown; description?: unknown }) {
  const m = await db.module.findUnique({ where: { id: moduleId } });
  if (!m) throw notFound();
  await loadManagedCourse(ctx, m.courseId);
  const d = z.object({ title: z.string().trim().min(2).max(160), description: z.string().trim().max(2000).optional() }).parse(input);
  await db.module.update({ where: { id: moduleId }, data: { title: d.title, description: d.description || null } });
}

export async function deleteModule(ctx: AuthContext, moduleId: string) {
  const m = await db.module.findUnique({ where: { id: moduleId }, include: { _count: { select: { lessons: true } } } });
  if (!m) throw notFound();
  const course = await loadManagedCourse(ctx, m.courseId);
  if (m._count.lessons) throw invalid("Remova ou mova as aulas deste módulo antes de excluí-lo.");
  await db.module.delete({ where: { id: moduleId } });
  await renumber("module", { courseId: m.courseId });
  await audit({ action: "course.updated", companyId: course.companyId, actorUserId: ctx.userId, entityType: "module", entityId: moduleId, metadata: { deleted: m.title } });
}

async function renumber(kind: "module" | "lesson" | "item", where: { courseId?: string; moduleId?: string; lessonId?: string }) {
  if (kind === "module") {
    const rows = await db.module.findMany({ where: { courseId: where.courseId }, orderBy: { position: "asc" }, select: { id: true } });
    await db.$transaction(rows.map((r, i) => db.module.update({ where: { id: r.id }, data: { position: i + 1 } })));
  } else if (kind === "lesson") {
    const rows = await db.lesson.findMany({ where: { moduleId: where.moduleId }, orderBy: { position: "asc" }, select: { id: true } });
    await db.$transaction(rows.map((r, i) => db.lesson.update({ where: { id: r.id }, data: { position: i + 1 } })));
  } else {
    const rows = await db.lessonItem.findMany({ where: { lessonId: where.lessonId }, orderBy: { position: "asc" }, select: { id: true } });
    await db.$transaction(rows.map((r, i) => db.lessonItem.update({ where: { id: r.id }, data: { position: i + 1 } })));
  }
}

/**
 * Reordena o conteúdo do curso de uma vez (arrastar e soltar): recebe a lista de
 * módulos com suas aulas na nova ordem. Aulas podem mudar de módulo.
 */
export async function reorderOutline(ctx: AuthContext, courseId: string, outline: unknown) {
  await loadManagedCourse(ctx, courseId);
  const data = z.array(z.object({ moduleId: z.string(), lessonIds: z.array(z.string()) })).max(500).parse(outline);
  const modules = await db.module.findMany({ where: { courseId }, select: { id: true } });
  const lessons = await db.lesson.findMany({ where: { courseId }, select: { id: true } });
  const mIds = new Set(modules.map((m) => m.id)), lIds = new Set(lessons.map((l) => l.id));
  const seenM = new Set<string>(), seenL = new Set<string>();
  for (const m of data) {
    if (!mIds.has(m.moduleId) || seenM.has(m.moduleId)) throw invalid("Ordem inválida.");
    seenM.add(m.moduleId);
    for (const l of m.lessonIds) { if (!lIds.has(l) || seenL.has(l)) throw invalid("Ordem inválida."); seenL.add(l); }
  }
  if (seenM.size !== mIds.size || seenL.size !== lIds.size) throw invalid("A nova ordem precisa conter todo o conteúdo do curso.");
  await db.$transaction([
    ...data.map((m, i) => db.module.update({ where: { id: m.moduleId }, data: { position: i + 1 } })),
    ...data.flatMap((m) => m.lessonIds.map((l, j) => db.lesson.update({ where: { id: l }, data: { moduleId: m.moduleId, position: j + 1 } }))),
  ]);
}

// ------------------------------------------------------------ aulas

export async function addLesson(ctx: AuthContext, moduleId: string, title: string) {
  const m = await db.module.findUnique({ where: { id: moduleId } });
  if (!m) throw notFound();
  await loadManagedCourse(ctx, m.courseId);
  const t = z.string().trim().min(2, "Informe o título da aula.").max(160).parse(title);
  const max = await db.lesson.aggregate({ where: { moduleId }, _max: { position: true } });
  return db.lesson.create({ data: { courseId: m.courseId, moduleId, title: t, position: (max._max.position ?? 0) + 1 } });
}

export const lessonSchema = z.object({
  title: z.string().trim().min(2).max(160),
  summary: z.string().trim().max(2000).optional().transform((v) => v || null),
  durationMinutes: z.coerce.number().int().min(0).max(6000),
  isPreview: z.string().optional().transform((v) => v === "on"),
  releaseType: z.enum(["IMMEDIATE", "DATE", "DAYS_AFTER_ENROLL", "AFTER_LESSON"]),
  releaseAt: z.string().optional().transform((v) => (v ? new Date(v) : null)),
  releaseDays: z.string().optional().transform((v) => (v ? Number(v) : null)),
  prerequisiteLessonId: z.string().optional().transform((v) => v || null),
}).superRefine((d, c) => {
  if (d.releaseType === "DATE" && (!d.releaseAt || isNaN(d.releaseAt.getTime()))) c.addIssue({ code: "custom", path: ["releaseAt"], message: "Informe a data de liberação." });
  if (d.releaseType === "DAYS_AFTER_ENROLL" && (d.releaseDays === null || !Number.isInteger(d.releaseDays) || d.releaseDays < 1 || d.releaseDays > 3650)) c.addIssue({ code: "custom", path: ["releaseDays"], message: "Informe o número de dias (1 a 3650)." });
  if (d.releaseType === "AFTER_LESSON" && !d.prerequisiteLessonId) c.addIssue({ code: "custom", path: ["prerequisiteLessonId"], message: "Escolha a aula pré-requisito." });
});

export async function updateLesson(ctx: AuthContext, lessonId: string, input: unknown) {
  const { lesson, course } = await loadManagedLesson(ctx, lessonId);
  const d = lessonSchema.parse(input);
  if (d.prerequisiteLessonId) {
    if (d.prerequisiteLessonId === lessonId) throw invalid("Uma aula não pode ser pré-requisito dela mesma.");
    const p = await db.lesson.findFirst({ where: { id: d.prerequisiteLessonId, courseId: lesson.courseId } });
    if (!p) throw invalid("A aula pré-requisito precisa ser do mesmo curso.");
    // evita ciclos: segue a cadeia de pré-requisitos
    let cur: string | null = p.prerequisiteLessonId, guard = 0;
    while (cur && guard++ < 1000) {
      if (cur === lessonId) throw invalid("Esta escolha criaria um ciclo de pré-requisitos.");
      cur = (await db.lesson.findUnique({ where: { id: cur }, select: { prerequisiteLessonId: true } }))?.prerequisiteLessonId ?? null;
    }
  }
  await db.lesson.update({
    where: { id: lessonId },
    data: {
      title: d.title, summary: d.summary, durationMinutes: d.durationMinutes, isPreview: d.isPreview, releaseType: d.releaseType,
      releaseAt: d.releaseType === "DATE" ? d.releaseAt : null,
      releaseDays: d.releaseType === "DAYS_AFTER_ENROLL" ? d.releaseDays : null,
      prerequisiteLessonId: d.releaseType === "AFTER_LESSON" ? d.prerequisiteLessonId : null,
    },
  });
  await audit({ action: "course.updated", companyId: course.companyId, actorUserId: ctx.userId, entityType: "lesson", entityId: lessonId });
}

export async function deleteLesson(ctx: AuthContext, lessonId: string) {
  const { lesson, course } = await loadManagedLesson(ctx, lessonId);
  const progress = await db.lessonProgress.count({ where: { lessonId, status: { not: "NOT_STARTED" } } });
  if (progress && course.status === "PUBLISHED") throw invalid("Alunos já iniciaram esta aula. Para preservar o histórico, despublique o curso antes de excluir.");
  await db.lesson.delete({ where: { id: lessonId } });
  await renumber("lesson", { moduleId: lesson.moduleId });
  await audit({ action: "course.updated", companyId: course.companyId, actorUserId: ctx.userId, entityType: "lesson", entityId: lessonId, metadata: { deleted: true } });
}

export async function getLessonForEdit(ctx: AuthContext, lessonId: string) {
  const { course } = await loadManagedLesson(ctx, lessonId);
  const lesson = await db.lesson.findUniqueOrThrow({
    where: { id: lessonId },
    include: { module: true, items: { orderBy: { position: "asc" }, include: { asset: { include: { _count: { select: { pages: true } } } } } } },
  });
  const siblings = await db.lesson.findMany({ where: { courseId: course.id, id: { not: lessonId } }, orderBy: [{ module: { position: "asc" } }, { position: "asc" }], select: { id: true, title: true, module: { select: { position: true } }, position: true } });
  return { course, lesson, siblings };
}

// ------------------------------------------------------------ conteúdos da aula

const itemSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("TEXT"), title: z.string().trim().max(160).optional(), body: z.string().trim().min(1, "Escreva o texto.").max(100_000) }),
  z.object({ type: z.literal("LINK"), title: z.string().trim().min(2, "Informe o título do link.").max(160), url: z.string().trim().url("Link inválido.").refine((u) => /^https?:\/\//.test(u), "Use http ou https.") }),
  z.object({ type: z.literal("EMBED"), title: z.string().trim().max(160).optional(), url: z.string().trim().min(5) }),
  z.object({ type: z.enum(["VIDEO", "AUDIO", "PDF", "PRESENTATION", "IMAGE", "FILE"]), title: z.string().trim().max(160).optional(), assetId: z.string().min(1, "Envie o arquivo.") }),
]);

const ASSET_FOR_ITEM: Record<string, string[]> = {
  VIDEO: ["VIDEO"], AUDIO: ["AUDIO"], PDF: ["PDF"], PRESENTATION: ["PRESENTATION"], IMAGE: ["IMAGE"],
  FILE: ["DOCUMENT", "SPREADSHEET", "PDF", "PRESENTATION", "IMAGE", "OTHER", "AUDIO"],
};

export async function addItem(ctx: AuthContext, lessonId: string, input: unknown) {
  const { course } = await loadManagedLesson(ctx, lessonId);
  const d = itemSchema.parse(input);
  let data: { type: typeof d.type; title: string | null; body?: string; url?: string; assetId?: string } = { type: d.type, title: d.title || null };
  if (d.type === "TEXT") data.body = d.body;
  else if (d.type === "LINK") data.url = d.url;
  else if (d.type === "EMBED") {
    const e = parseEmbedUrl(d.url);
    if (!e) throw invalid("Use um link do YouTube, do Vimeo ou do Panda Vídeo (o endereço que começa com player-vz).");
    data.url = e.canonical;
  } else {
    const asset = await db.mediaAsset.findFirst({ where: { id: d.assetId, companyId: course.companyId } });
    if (!asset) throw invalid("Arquivo não encontrado.");
    if (!ASSET_FOR_ITEM[d.type].includes(asset.kind)) throw invalid("O tipo do arquivo não corresponde ao conteúdo escolhido.");
    data = { ...data, assetId: asset.id, title: d.title || asset.originalName };
  }
  const max = await db.lessonItem.aggregate({ where: { lessonId }, _max: { position: true } });
  const item = await db.lessonItem.create({ data: { ...data, lessonId, position: (max._max.position ?? 0) + 1, allowDownload: d.type === "FILE" } });
  await audit({ action: "course.updated", companyId: course.companyId, actorUserId: ctx.userId, entityType: "lesson_item", entityId: item.id, metadata: { type: d.type } });
  await touchLesson(lessonId);
  return item;
}

export async function updateItem(ctx: AuthContext, itemId: string, input: unknown) {
  const item = await db.lessonItem.findUnique({ where: { id: itemId } });
  if (!item) throw notFound();
  await loadManagedLesson(ctx, item.lessonId);
  const d = z.object({
    title: z.string().trim().max(160).optional().transform((v) => v || null),
    body: z.string().trim().max(100_000).optional(),
    allowDownload: z.string().optional().transform((v) => v === "on"),
    required: z.string().optional().transform((v) => v === "on"),
    minWatchPercent: z.coerce.number().int().min(10).max(100).optional(),
  }).parse(input);
  await db.lessonItem.update({
    where: { id: itemId },
    data: { title: d.title, ...(item.type === "TEXT" && d.body ? { body: d.body } : {}), allowDownload: d.allowDownload, required: d.required, ...(d.minWatchPercent ? { minWatchPercent: d.minWatchPercent } : {}) },
  });
  await touchLesson(item.lessonId);
}

export async function moveItem(ctx: AuthContext, itemId: string, dir: "up" | "down") {
  const item = await db.lessonItem.findUnique({ where: { id: itemId } });
  if (!item) throw notFound();
  await loadManagedLesson(ctx, item.lessonId);
  const other = await db.lessonItem.findFirst({
    where: { lessonId: item.lessonId, position: dir === "up" ? { lt: item.position } : { gt: item.position } },
    orderBy: { position: dir === "up" ? "desc" : "asc" },
  });
  if (!other) return;
  await db.$transaction([
    db.lessonItem.update({ where: { id: item.id }, data: { position: other.position } }),
    db.lessonItem.update({ where: { id: other.id }, data: { position: item.position } }),
  ]);
}

export async function deleteItem(ctx: AuthContext, itemId: string) {
  const item = await db.lessonItem.findUnique({ where: { id: itemId } });
  if (!item) throw notFound();
  await loadManagedLesson(ctx, item.lessonId);
  await db.lessonItem.delete({ where: { id: itemId } });
  await renumber("item", { lessonId: item.lessonId });
  await touchLesson(item.lessonId);
}

/** Marca a aula como alterada para a base de conhecimento da IA ser reindexada. */
async function touchLesson(lessonId: string) {
  await db.lesson.update({ where: { id: lessonId }, data: { updatedAt: new Date() }, select: { id: true } });
}
