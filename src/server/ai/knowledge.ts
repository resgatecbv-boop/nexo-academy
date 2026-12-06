import { Prisma, type KnowledgeSource } from "@prisma/client";
import { db } from "@/lib/db";
import { notFound } from "@/lib/errors";
import type { AuthContext } from "@/lib/rbac/context";
import { loadManagedCourse } from "@/server/course-access";
import { getStudentCourse } from "@/server/learning";

const CHUNK = 1400;

/** Divide um texto em trechos de ~1.400 caracteres, respeitando parágrafos. */
export function splitText(text: string, size = CHUNK): string[] {
  const clean = text.replace(/\r/g, "").replace(/[ \t]+/g, " ").trim();
  if (!clean) return [];
  const paras = clean.split(/\n{2,}/);
  const out: string[] = [];
  let cur = "";
  for (const p of paras) {
    if ((cur + "\n\n" + p).length > size && cur) { out.push(cur); cur = ""; }
    if (p.length > size) {
      for (let i = 0; i < p.length; i += size) out.push(p.slice(i, i + size));
    } else {
      cur = cur ? `${cur}\n\n${p}` : p;
    }
  }
  if (cur) out.push(cur);
  return out;
}

type ChunkInput = { lessonId: string | null; source: KnowledgeSource; title: string; locator: string | null; content: string };

/** Reconstrói a base de conhecimento do curso a partir do material cadastrado. */
export async function reindexCourse(courseId: string) {
  const course = await db.course.findUnique({
    where: { id: courseId },
    include: {
      modules: {
        orderBy: { position: "asc" },
        include: {
          lessons: {
            orderBy: { position: "asc" },
            include: { items: { orderBy: { position: "asc" }, include: { asset: { include: { pages: { orderBy: { index: "asc" }, select: { index: true, text: true } } } } } } },
          },
        },
      },
    },
  });
  if (!course) throw notFound("Curso não encontrado.");
  const chunks: ChunkInput[] = [];
  const info = [
    course.description && `Descrição: ${course.description}`,
    course.objectives && `Objetivos: ${course.objectives}`,
    course.targetAudience && `Público-alvo: ${course.targetAudience}`,
    course.prerequisitesText && `Pré-requisitos: ${course.prerequisitesText}`,
    course.syllabus && `Conteúdo programático: ${course.syllabus}`,
  ].filter(Boolean).join("\n\n");
  for (const c of splitText(info)) chunks.push({ lessonId: null, source: "COURSE_INFO", title: `Curso — ${course.title}`, locator: null, content: c });

  for (const m of course.modules) {
    for (const l of m.lessons) {
      const label = `Aula ${m.position}.${l.position} — ${l.title}`;
      if (l.summary) chunks.push({ lessonId: l.id, source: "LESSON_TEXT", title: label, locator: "Resumo", content: l.summary });
      for (const it of l.items) {
        if (it.body) for (const c of splitText(it.body)) chunks.push({ lessonId: l.id, source: "LESSON_TEXT", title: label, locator: it.title ?? "Texto da aula", content: c });
        const asset = it.asset;
        if (asset && asset.status === "READY" && asset.pages.length) {
          const unit = asset.kind === "PRESENTATION" ? "Slide" : "Página";
          for (const p of asset.pages) {
            if (!p.text.trim()) continue;
            for (const c of splitText(p.text)) chunks.push({ lessonId: l.id, source: "DOCUMENT_PAGE", title: `${label} · ${it.title ?? asset.originalName}`, locator: `${unit} ${p.index}`, content: c });
          }
        }
      }
    }
  }
  await db.$transaction([
    db.knowledgeChunk.deleteMany({ where: { courseId } }),
    db.knowledgeChunk.createMany({ data: chunks.map((c) => ({ ...c, companyId: course.companyId, courseId })) }),
    db.course.update({ where: { id: courseId }, data: { kbIndexedAt: new Date() }, select: { id: true } }),
  ]);
  return chunks.length;
}

export async function reindexCourseAsManager(ctx: AuthContext, courseId: string) {
  await loadManagedCourse(ctx, courseId);
  return reindexCourse(courseId);
}

/** Reindexa cursos alterados depois da última indexação (rotina do worker). */
export async function reindexStaleCourses(limit = 20) {
  const rows = await db.$queryRaw<{ id: string }[]>`
    SELECT c.id FROM "Course" c
    WHERE c."kbIndexedAt" IS NULL OR c."updatedAt" > c."kbIndexedAt"
       OR EXISTS (SELECT 1 FROM "Lesson" l WHERE l."courseId" = c.id AND l."updatedAt" > c."kbIndexedAt")
       OR EXISTS (SELECT 1 FROM "Lesson" l JOIN "LessonItem" i ON i."lessonId" = l.id JOIN "MediaAsset" a ON a.id = i."assetId"
                  WHERE l."courseId" = c.id AND a."updatedAt" > c."kbIndexedAt")
    LIMIT ${limit}`;
  for (const r of rows) await reindexCourse(r.id);
  return rows.length;
}

export type KnowledgeHit = { id: string; title: string; locator: string | null; lessonId: string | null; content: string; rank: number };

/** Palavras relevantes da pergunta (para busca e para o modo de teste). */
export function keywords(q: string) {
  const stop = new Set("a o os as de da do das dos e é em um uma para por com sem que qual quais como quando onde porque sobre essa esse esta este isso isto me minha meu se no na nos nas ao aos à às mais menos ser ter foi são pelo pela".split(" "));
  return q.toLowerCase().normalize("NFC").split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2 && !stop.has(w)).slice(0, 12);
}

/**
 * Busca textual em português (PostgreSQL full-text, com radicais e pesos título/conteúdo).
 * Se nenhuma palavra casar, devolve os primeiros trechos das aulas permitidas.
 */
export async function searchKnowledge(courseId: string, query: string, allowedLessonIds: string[] | null, limit = 6): Promise<KnowledgeHit[]> {
  const words = keywords(query);
  const lessonFilter = allowedLessonIds === null
    ? Prisma.sql`TRUE`
    : allowedLessonIds.length
      ? Prisma.sql`("lessonId" IS NULL OR "lessonId" IN (${Prisma.join(allowedLessonIds)}))`
      : Prisma.sql`"lessonId" IS NULL`;
  if (words.length) {
    const tsq = words.join(" OR ");
    const hits = await db.$queryRaw<KnowledgeHit[]>`
      SELECT id, title, locator, "lessonId", content, ts_rank(search, websearch_to_tsquery('portuguese', ${tsq}))::float AS rank
      FROM "KnowledgeChunk"
      WHERE "courseId" = ${courseId} AND ${lessonFilter} AND search @@ websearch_to_tsquery('portuguese', ${tsq})
      ORDER BY rank DESC LIMIT ${limit}`;
    if (hits.length) return hits;
  }
  return [];
}

/** Primeiros trechos das aulas permitidas (quando o pedido não traz palavras-chave). */
export async function firstChunks(courseId: string, allowedLessonIds: string[] | null, limit = 6): Promise<KnowledgeHit[]> {
  const rows = await db.knowledgeChunk.findMany({
    where: { courseId, ...(allowedLessonIds === null ? {} : { OR: [{ lessonId: null }, { lessonId: { in: allowedLessonIds } }] }) },
    orderBy: { createdAt: "asc" }, take: limit,
    select: { id: true, title: true, locator: true, lessonId: true, content: true },
  });
  return rows.map((r) => ({ ...r, rank: 0 }));
}

/** Trechos de uma aula específica (para "resuma esta aula"). */
export async function lessonChunks(courseId: string, lessonId: string, limit = 8): Promise<KnowledgeHit[]> {
  const rows = await db.knowledgeChunk.findMany({ where: { courseId, lessonId }, orderBy: { createdAt: "asc" }, take: limit, select: { id: true, title: true, locator: true, lessonId: true, content: true } });
  return rows.map((r) => ({ ...r, rank: 1 }));
}

/** Aulas que o usuário pode consultar pela IA: as liberadas para o aluno, ou todas para quem gerencia. */
export async function allowedLessonsFor(ctx: AuthContext, courseId: string): Promise<{ lessonIds: string[] | null; courseTitle: string; manager: boolean; enrollmentId: string | null }> {
  const view = await getStudentCourse(ctx, courseId);
  const lessons = view.modules.flatMap((m) => m.lessons);
  if (view.manager && view.preview) return { lessonIds: null, courseTitle: view.course.title, manager: true, enrollmentId: null };
  return {
    lessonIds: lessons.filter((l) => l.availability.available).map((l) => l.id),
    courseTitle: view.course.title,
    manager: view.manager,
    enrollmentId: view.enrollment?.id ?? null,
  };
}
