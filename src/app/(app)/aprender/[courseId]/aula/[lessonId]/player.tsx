"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Button, ButtonLink, Card, Input, cx } from "@/components/ui";

export type PlayerItem = {
  id: string;
  type: string;
  title: string | null;
  body: string | null;
  required: boolean;
  minWatchPercent: number;
  url: string | null;
  embed: string | null;
  processing: boolean;
  src: string | null;
  download: string | null;
  fileName: string | null;
  duration: number | null;
  pages: { n: number; src: string; thumb: string; text: string }[];
  notes: string | null;
  progress: { position: number; watched: number; lastPage: number; pagesSeen: number[]; completed: boolean } | null;
};

type ProgressResult = { completed?: boolean; lessonCompleted?: boolean; error?: string };

async function post(body: Record<string, unknown>): Promise<ProgressResult> {
  try {
    const r = await fetch("/api/progresso", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive: true });
    const j = await r.json().catch(() => ({}));
    return r.ok ? j : { error: j.error ?? "Não foi possível registrar o progresso." };
  } catch {
    return { error: "Sem conexão. O progresso será enviado novamente no próximo registro." };
  }
}

const TRACKED = new Set(["VIDEO", "AUDIO", "PDF", "PRESENTATION"]);

export function LessonPlayer({ courseId, items, tracking, lessonDone, prevId, nextId, nextAvailable }: {
  courseId: string; items: PlayerItem[]; tracking: boolean; lessonDone: boolean; prevId: string | null; nextId: string | null; nextAvailable: boolean;
}) {
  const router = useRouter();
  const [done, setDone] = useState<Record<string, boolean>>(() => Object.fromEntries(items.map((i) => [i.id, !!i.progress?.completed])));
  const [lessonComplete, setLessonComplete] = useState(lessonDone);
  const [error, setError] = useState<string | null>(null);

  const onResult = useCallback((itemId: string, r: ProgressResult) => {
    if (r.error) { setError(r.error); return; }
    setError(null);
    if (r.completed) setDone((d) => ({ ...d, [itemId]: true }));
    if (r.lessonCompleted && !lessonComplete) { setLessonComplete(true); router.refresh(); }
  }, [lessonComplete, router]);

  // Tempo de estudo: um sinal a cada 30 s enquanto a aba estiver visível.
  useEffect(() => {
    if (!tracking || items.length === 0) return;
    const t = setInterval(() => {
      if (document.visibilityState === "visible") void post({ itemId: items[0].id });
    }, 30_000);
    return () => clearInterval(t);
  }, [tracking, items]);

  const required = items.filter((i) => i.required);
  const doneCount = required.filter((i) => done[i.id]).length;

  return (
    <div className="space-y-4">
      {error && <Alert tone="error">{error}</Alert>}
      {items.length === 0 && <Card><p className="text-muted">Esta aula ainda não tem conteúdo.</p></Card>}
      {items.map((item, idx) => (
        <Card key={item.id} className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h2 className="font-semibold">{item.title || `Conteúdo ${idx + 1}`}</h2>
            <span className={cx("rounded-full px-2.5 py-0.5 text-xs font-medium", done[item.id] ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300" : "bg-surface-2 text-muted")}>
              {done[item.id] ? "Concluído" : item.required ? "Obrigatório" : "Opcional"}
            </span>
          </div>
          <ItemBody item={item} tracking={tracking} onResult={onResult} />
          {item.download && <a href={item.download} className="inline-block text-sm font-medium text-brand hover:underline">Baixar {item.fileName ?? "arquivo"}</a>}
          {tracking && !done[item.id] && (!TRACKED.has(item.type) || (!item.src && item.pages.length === 0 && !item.processing)) && (
            <ConfirmItem itemId={item.id} onResult={onResult} />
          )}
          {tracking && !done[item.id] && TRACKED.has(item.type) && (item.src || item.pages.length > 0) && (
            <p className="text-xs text-muted">
              {item.type === "VIDEO" || item.type === "AUDIO"
                ? `Conclui automaticamente ao assistir ${item.minWatchPercent}% do conteúdo. Avanços no tempo não contam como assistidos.`
                : "Conclui automaticamente ao visualizar todas as páginas."}
            </p>
          )}
        </Card>
      ))}

      <Card className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          {lessonComplete
            ? <p className="font-semibold text-emerald-700 dark:text-emerald-400">Aula concluída.</p>
            : <p className="text-sm text-muted">{tracking ? `${doneCount} de ${required.length} conteúdo(s) obrigatório(s) concluído(s).` : "Pré-visualização."}</p>}
        </div>
        {prevId && <ButtonLink variant="secondary" href={`/aprender/${courseId}/aula/${prevId}`}>← Anterior</ButtonLink>}
        {nextId && (nextAvailable || lessonComplete
          ? <ButtonLink href={`/aprender/${courseId}/aula/${nextId}`}>Próxima aula →</ButtonLink>
          : <span className="text-sm text-muted" title="Conclua esta aula ou aguarde a liberação">Próxima aula bloqueada</span>)}
        {!nextId && <ButtonLink variant="secondary" href={`/aprender/${courseId}`}>Voltar ao curso</ButtonLink>}
      </Card>
    </div>
  );
}

function ItemBody({ item, tracking, onResult }: { item: PlayerItem; tracking: boolean; onResult: (id: string, r: ProgressResult) => void }) {
  if (item.processing) return <Alert>Este arquivo ainda está sendo processado. Volte em alguns minutos.</Alert>;
  switch (item.type) {
    case "TEXT":
      return <div className="whitespace-pre-line leading-relaxed">{item.body}</div>;
    case "EMBED":
      return item.embed ? (
        <div className="aspect-video overflow-hidden rounded-lg bg-black">
          <iframe src={item.embed} title={item.title ?? "Vídeo"} className="size-full" allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
        </div>
      ) : <p className="text-muted">{item.notes ? "Vídeo bloqueado." : "Link de vídeo inválido."}</p>;
    case "VIDEO":
    case "AUDIO":
      return item.src ? <MediaPlayer item={item} tracking={tracking} onResult={onResult} /> : <p className="text-muted">Arquivo indisponível.</p>;
    case "PDF":
    case "PRESENTATION":
      return item.pages.length ? <PageViewer item={item} tracking={tracking} onResult={onResult} /> : <p className="text-muted">Visualização indisponível para este arquivo.</p>;
    case "IMAGE":
      // eslint-disable-next-line @next/next/no-img-element
      return item.src ? <img src={item.src} alt={item.title ?? ""} className="max-h-[70vh] w-auto rounded-lg" /> : null;
    case "LINK":
      return item.url ? <a href={item.url} target="_blank" rel="noopener noreferrer" className="break-all text-brand hover:underline">{item.url} ↗</a> : null;
    default:
      return item.body ? <p className="whitespace-pre-line">{item.body}</p> : null;
  }
}

function ConfirmItem({ itemId, onResult }: { itemId: string; onResult: (id: string, r: ProgressResult) => void }) {
  const [pending, setPending] = useState(false);
  return (
    <Button variant="secondary" disabled={pending} onClick={async () => {
      setPending(true);
      const r = await post({ action: "confirm", itemId });
      setPending(false);
      onResult(itemId, r.error ? r : { ...r, completed: true });
    }}>{pending ? "Registrando…" : "Marcar como concluído"}</Button>
  );
}

// ------------------------------------------------------------------ vídeo e áudio

const SPEEDS = [0.75, 1, 1.25, 1.5, 2];

function MediaPlayer({ item, tracking, onResult }: { item: PlayerItem; tracking: boolean; onResult: (id: string, r: ProgressResult) => void }) {
  const ref = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const [speed, setSpeed] = useState(1);
  const busy = useRef(false);

  const beat = useCallback(async () => {
    const el = ref.current;
    if (!tracking || !el || busy.current) return;
    busy.current = true;
    const r = await post({ itemId: item.id, position: Math.floor(el.currentTime), playing: !el.paused });
    busy.current = false;
    onResult(item.id, r);
  }, [item.id, tracking, onResult]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const resume = () => { if (item.progress?.position && item.progress.position < (el.duration || Infinity) - 5) el.currentTime = item.progress.position; };
    el.addEventListener("loadedmetadata", resume, { once: true });
    const t = setInterval(() => { if (!el.paused) void beat(); }, 15_000);
    const onPause = () => void beat();
    el.addEventListener("pause", onPause);
    el.addEventListener("ended", onPause);
    const onRate = () => { if (el.playbackRate > 2) el.playbackRate = 2; };
    el.addEventListener("ratechange", onRate);
    return () => { clearInterval(t); el.removeEventListener("pause", onPause); el.removeEventListener("ended", onPause); el.removeEventListener("ratechange", onRate); };
  }, [beat, item.progress?.position]);

  useEffect(() => { if (ref.current) ref.current.playbackRate = speed; }, [speed]);

  const common = { ref, src: item.src!, controls: true, preload: "metadata" as const, controlsList: item.download ? undefined : "nodownload", onContextMenu: item.download ? undefined : (e: React.MouseEvent) => e.preventDefault() };
  return (
    <div className="space-y-2">
      {item.type === "VIDEO"
        ? <video {...common} className="aspect-video w-full rounded-lg bg-black" playsInline />
        : <audio {...common} className="w-full" />}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted">Velocidade:</span>
        {SPEEDS.map((s) => (
          <button key={s} type="button" onClick={() => setSpeed(s)} aria-pressed={speed === s}
            className={cx("min-h-9 rounded-md border px-2.5", speed === s ? "border-brand bg-brand-soft text-brand-strong" : "border-line hover:bg-surface-2")}>
            {String(s).replace(".", ",")}×
          </button>
        ))}
        {item.progress?.position ? <span className="ml-auto text-xs text-muted">Retomado de onde você parou.</span> : null}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ PDF e apresentações

function PageViewer({ item, tracking, onResult }: { item: PlayerItem; tracking: boolean; onResult: (id: string, r: ProgressResult) => void }) {
  const total = item.pages.length;
  const [page, setPage] = useState(() => Math.min(Math.max(item.progress?.lastPage || 1, 1), total));
  const [zoom, setZoom] = useState(100);
  const [query, setQuery] = useState("");
  const [seen, setSeen] = useState(() => new Set(item.progress?.pagesSeen ?? []));
  const box = useRef<HTMLDivElement>(null);

  // registra a página depois de 1,5 s visível
  useEffect(() => {
    if (!tracking) return;
    const t = setTimeout(async () => {
      const r = await post({ itemId: item.id, page });
      if (!r.error) setSeen((s) => new Set(s).add(page));
      onResult(item.id, r);
    }, 1500);
    return () => clearTimeout(t);
  }, [page, item.id, tracking, onResult]);

  const go = useCallback((n: number) => setPage(Math.min(Math.max(n, 1), total)), [total]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === "ArrowRight" || e.key === "PageDown") { e.preventDefault(); setPage((p) => Math.min(p + 1, total)); }
      if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); setPage((p) => Math.max(p - 1, 1)); }
    };
    el.addEventListener("keydown", onKey);
    return () => el.removeEventListener("keydown", onKey);
  }, [total]);

  const matches = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("pt-BR");
    if (q.length < 2) return [];
    return item.pages.filter((p) => p.text.toLocaleLowerCase("pt-BR").includes(q)).map((p) => p.n);
  }, [query, item.pages]);

  const current = item.pages[page - 1];
  const fullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void box.current?.requestFullscreen?.();
  };

  return (
    <div ref={box} tabIndex={0} className="space-y-3 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-brand [&:fullscreen]:overflow-auto [&:fullscreen]:bg-surface [&:fullscreen]:p-4">
      {item.notes && <p className="text-xs text-muted">{item.notes}</p>}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Button variant="secondary" onClick={() => go(page - 1)} disabled={page <= 1} aria-label="Página anterior">‹</Button>
        <span className="tabular-nums">Página
          <input type="number" min={1} max={total} value={page} onChange={(e) => go(Number(e.target.value) || 1)} aria-label="Ir para a página"
            className="mx-1 w-14 rounded-md border border-line bg-surface px-1 py-1 text-center" />
          de {total}</span>
        <Button variant="secondary" onClick={() => go(page + 1)} disabled={page >= total} aria-label="Próxima página">›</Button>
        <span className="mx-1 h-6 w-px bg-line" aria-hidden />
        <Button variant="ghost" onClick={() => setZoom((z) => Math.max(50, z - 25))} aria-label="Diminuir zoom">−</Button>
        <span className="w-12 text-center tabular-nums">{zoom}%</span>
        <Button variant="ghost" onClick={() => setZoom((z) => Math.min(250, z + 25))} aria-label="Aumentar zoom">+</Button>
        <Button variant="ghost" onClick={fullscreen}>Tela cheia</Button>
        {tracking && <span className="ml-auto text-xs text-muted">{seen.size} de {total} página(s) vista(s)</span>}
      </div>

      <div className="overflow-auto rounded-lg border border-line bg-surface-2 p-2" style={{ maxHeight: "80vh" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img key={current.n} src={current.src} alt={`Página ${current.n}`} className="mx-auto h-auto max-w-none select-none bg-white shadow"
          style={{ width: `${zoom}%` }} draggable={false} onContextMenu={item.download ? undefined : (e) => e.preventDefault()} />
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1" aria-label="Miniaturas">
        {item.pages.map((p) => (
          <button key={p.n} type="button" onClick={() => setPage(p.n)} aria-label={`Página ${p.n}`} aria-current={p.n === page ? "page" : undefined}
            className={cx("relative shrink-0 rounded border-2", p.n === page ? "border-brand" : "border-transparent hover:border-line")}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.thumb} alt="" loading="lazy" className="h-20 w-auto bg-white" />
            <span className={cx("absolute bottom-0.5 right-0.5 rounded px-1 text-[10px]", seen.has(p.n) ? "bg-emerald-600 text-white" : "bg-black/60 text-white")}>{p.n}</span>
          </button>
        ))}
      </div>

      {item.pages.some((p) => p.text.trim()) && (
        <div className="space-y-2">
          <Input type="search" placeholder="Buscar no conteúdo" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Buscar no conteúdo" />
          {query.trim().length >= 2 && (
            matches.length === 0 ? <p className="text-sm text-muted">Nenhuma página contém “{query}”.</p> : (
              <p className="flex flex-wrap items-center gap-1 text-sm">
                <span className="text-muted">Encontrado nas páginas:</span>
                {matches.map((n) => <button key={n} type="button" onClick={() => setPage(n)} className="rounded border border-line px-2 py-0.5 hover:border-brand">{n}</button>)}
              </p>
            )
          )}
        </div>
      )}
    </div>
  );
}
