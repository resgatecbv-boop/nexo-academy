import Link from "next/link";
import { requireAuth } from "@/lib/auth/current";
import { AppError } from "@/lib/errors";
import { openLesson } from "@/server/learning";
import { signedFileUrl } from "@/lib/signed-url";
import { VideoProtectionError, embedForViewer } from "@/server/video-protection";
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
  const drmCache = new Map();
  const embeds = new Map(await Promise.all(d.lesson.items.filter((i) => i.type === "EMBED" && i.url).map(async (i) =>
    [i.id, await embedForViewer(d.course.companyId, i.url!, { name: ctx.name, email: ctx.email }, drmCache)
      // Proteção ligada com chave ilegível: bloqueia o vídeo (nunca libera sem a marca d'água).
      .catch((e) => { if (e instanceof VideoProtectionError) return e; throw e; })] as const)));
  const items: PlayerItem[] = d.lesson.items.map((i) => {
    const a = i.asset && i.asset.status === "READY" ? i.asset : null;
    const p = d.itemProgress[i.id];
    return {
      id: i.id, type: i.type, title: i.title, body: i.body, required: i.required, minWatchPercent: i.minWatchPercent,
      url: i.type === "LINK" ? i.url : null,
      embed: typeof embeds.get(i.id) === "string" ? (embeds.get(i.id) as string) : null,
      processing: !!i.asset && !a,
      src: a && ["VIDEO", "AUDIO", "IMAGE"].includes(i.type) ? sign(a.id, "original") : null,
      download: a && (i.allowDownload || i.type === "FILE") ? sign(a.id, "download") : null,
      fileName: i.asset?.originalName ?? null,
      duration: a?.durationSeconds ?? null,
      pages: a && a.pageCount ? a.pages.map((pg) => ({ n: pg.index, src: sign(a.id, `page-${pg.index}`), thumb: sign(a.id, `thumb-${pg.index}`), text: pg.text })) : [],
      notes: embeds.get(i.id) instanceof VideoProtectionError ? (embeds.get(i.id) as VideoProtectionError).message : a?.conversionNotes ?? null,
      progress: p ? { position: p.positionSeconds, watched: p.watchedSeconds, lastPage: p.lastPage, pagesSeen: p.pagesSeen, completed: p.completed } : null,
    };
  });
  const flat = d.modules.flatMap((m) => m.lessons.map((l) => ({ ...l, module: m.position })));
  const current = flat.find((l) => l.id === lessonId)!;
  const completed = flat.filter(l => l.completed).length;
  const percent = flat.length ? Math.round(completed / flat.length * 100) : 0;
  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      <nav className="flex flex-wrap items-center gap-1 text-sm text-muted" aria-label="Trilha">
        <Link href="/aprender" className="hover:text-brand">Meus cursos</Link><span>/</span>
        <Link href={`/aprender/${courseId}`} className="hover:text-brand">{d.course.title}</Link>
      </nav>
      {d.preview && <Alert>Pré-visualização de gestor: o progresso não é registrado.</Alert>}
      <header className="flex flex-wrap items-start justify-between gap-4 rounded-2xl bg-gradient-to-br from-zinc-950 via-zinc-900 to-orange-950 p-6 text-white sm:p-8">
        <div>
        <p className="text-xs font-bold uppercase tracking-widest text-orange-300">Módulo {d.lesson.module ? `${current.module}: ${d.lesson.module.title}` : ""}</p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">{current.module}.{current.position} {d.lesson.title}</h1>
        {d.lesson.summary && <p className="mt-2 text-zinc-300">{d.lesson.summary}</p>}
        </div>
        <ButtonLink variant="secondary" href={`/aprender/${courseId}/tutor?aula=${lessonId}`}>Perguntar ao tutor</ButtonLink>
      </header>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0"><LessonPlayer
        courseId={courseId}
        items={items}
        tracking={!d.preview}
        lessonDone={d.lessonDone}
        prevId={d.prevId}
        nextId={d.nextId}
        nextAvailable={d.nextAvailable || d.preview}
      /></div>
      <aside className="overflow-hidden rounded-2xl border border-white/10 bg-zinc-950 text-white xl:sticky xl:top-20">
        <div className="border-b border-white/10 p-5"><h2 className="text-lg font-bold">Conteúdo do curso</h2>{!d.preview && <><p className="mt-2 text-sm text-zinc-300">{completed} de {flat.length} aulas concluídas · {percent}%</p><div role="progressbar" aria-label="Progresso do curso" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} className="mt-3 h-2 overflow-hidden rounded-full bg-zinc-800"><div className="h-full rounded-full bg-orange-500" style={{width:`${percent}%`}}/></div></>}</div>
        <div className="max-h-[65vh] overflow-y-auto p-3">
          {d.modules.map(m => <details key={m.id} open={m.lessons.some(l => l.id === lessonId)} className="mb-2 rounded-lg border border-white/10 bg-zinc-900"><summary className="cursor-pointer px-3 py-3 text-sm font-bold">Módulo {m.position}: {m.title}</summary><ol className="space-y-1 border-t border-white/10 p-2">{m.lessons.map(l => {const selected=l.id===lessonId; const allowed=l.availability.available || d.preview; const body=<><span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-white/10">{l.completed ? "✓" : allowed ? "▶" : "–"}</span><span className="min-w-0 flex-1"><span className="block text-sm">{l.title}</span><span className="mt-1 block text-xs text-zinc-400">{selected ? "Aula atual" : l.completed ? "Concluída" : allowed ? "Disponível" : l.availability.reason}{l.durationMinutes ? ` · ${l.durationMinutes} min` : ""}</span></span></>;return <li key={l.id}>{allowed ? <Link aria-current={selected ? "page" : undefined} href={`/aprender/${courseId}/aula/${l.id}`} className={`flex gap-2 rounded-lg p-2 ${selected ? "border border-orange-500 bg-orange-950" : "hover:bg-white/10"}`}>{body}</Link> : <div aria-disabled="true" className="flex gap-2 rounded-lg p-2 opacity-60">{body}</div>}</li>})}</ol></details>)}
        </div><Link href={`/aprender/${courseId}`} className="block border-t border-white/10 p-4 text-center text-sm font-semibold text-orange-300 hover:bg-white/10">Visão geral do curso</Link>
      </aside></div>
    </div>
  );
}
