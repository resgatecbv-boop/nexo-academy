import Link from "next/link";
import { requireAuth } from "@/lib/auth/current";
import { AppError } from "@/lib/errors";
import { openLesson } from "@/server/learning";
import { signedFileUrl } from "@/lib/signed-url";
import { parseEmbedUrl } from "@/lib/embed";
import { Alert, ButtonLink, EmptyState } from "@/components/ui";
import { LessonPlayer, type PlayerItem } from "./player";

export const metadata = { title: "Aula" };
export const dynamic = "force-dynamic";

const TTL = 4 * 3600;

export default async function LessonPage({ params }: { params: Promise<{ courseId: string; lessonId: string }> }) {
  const ctx = await requireAuth();
  const { courseId, lessonId } = await params;
  let d: Awaited<ReturnType<typeof openLesson>>;
  try {
    d = await openLesson(ctx, courseId, lessonId);
  } catch (e) {
    if (e instanceof AppError) return <EmptyState title="Aula indisponível">{e.message} <Link href={`/aprender/${courseId}`} className="text-brand hover:underline">Voltar ao curso</Link></EmptyState>;
    throw e;
  }
  const sign = (id: string, v: string) => signedFileUrl(id, v, ctx.userId, TTL);
  const items: PlayerItem[] = d.lesson.items.map((i) => {
    const a = i.asset && i.asset.status === "READY" ? i.asset : null;
    const p = d.itemProgress[i.id];
    return {
      id: i.id, type: i.type, title: i.title, body: i.body, required: i.required, minWatchPercent: i.minWatchPercent,
      url: i.type === "LINK" ? i.url : null,
      embed: i.type === "EMBED" && i.url ? parseEmbedUrl(i.url)?.embed ?? null : null,
      processing: !!i.asset && !a,
      src: a && ["VIDEO", "AUDIO", "IMAGE"].includes(i.type) ? sign(a.id, "original") : null,
      download: a && (i.allowDownload || i.type === "FILE") ? sign(a.id, "download") : null,
      fileName: i.asset?.originalName ?? null,
      duration: a?.durationSeconds ?? null,
      pages: a && a.pageCount ? a.pages.map((pg) => ({ n: pg.index, src: sign(a.id, `page-${pg.index}`), thumb: sign(a.id, `thumb-${pg.index}`), text: pg.text })) : [],
      notes: a?.conversionNotes ?? null,
      progress: p ? { position: p.positionSeconds, watched: p.watchedSeconds, lastPage: p.lastPage, pagesSeen: p.pagesSeen, completed: p.completed } : null,
    };
  });
  const flat = d.modules.flatMap((m) => m.lessons.map((l) => ({ ...l, module: m.position })));
  const current = flat.find((l) => l.id === lessonId)!;
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <nav className="flex flex-wrap items-center gap-1 text-sm text-muted" aria-label="Trilha">
        <Link href="/aprender" className="hover:text-brand">Meus cursos</Link><span>/</span>
        <Link href={`/aprender/${courseId}`} className="hover:text-brand">{d.course.title}</Link>
      </nav>
      {d.preview && <Alert>Pré-visualização de gestor: o progresso não é registrado.</Alert>}
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
        <p className="text-sm text-muted">Módulo {d.lesson.module ? `${current.module}: ${d.lesson.module.title}` : ""}</p>
        <h1 className="text-2xl font-bold tracking-tight">{current.module}.{current.position} {d.lesson.title}</h1>
        {d.lesson.summary && <p className="mt-1 text-muted">{d.lesson.summary}</p>}
        </div>
        <ButtonLink variant="secondary" href={`/aprender/${courseId}/tutor?aula=${lessonId}`}>Perguntar ao tutor</ButtonLink>
      </header>
      <LessonPlayer
        courseId={courseId}
        items={items}
        tracking={!d.preview}
        lessonDone={d.lessonDone}
        prevId={d.prevId}
        nextId={d.nextId}
        nextAvailable={d.nextAvailable || d.preview}
      />
    </div>
  );
}
