"use client";
/* eslint-disable @next/next/no-img-element */

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ActionForm, ConfirmButton, SubmitButton } from "@/components/form";
import { Alert, Badge, Button, Field, Input, Select, Textarea, cx } from "@/components/ui";
import { addItemAction, deleteItemAction, deleteLessonAction, moveItemAction, updateItemAction, updateLessonAction } from "@/app/actions/courses";

type Asset = { id: string; name: string; status: string; error: string | null; notes: string | null; pages: number | null; duration: number | null; size: number; src: string | null; thumb: string | null };
type Item = { id: string; type: string; title: string | null; body: string | null; url: string | null; allowDownload: boolean; required: boolean; minWatchPercent: number; embed: string | null; asset: Asset | null };

const TYPE_LABEL: Record<string, string> = { TEXT: "Texto", VIDEO: "Vídeo", EMBED: "YouTube/Vimeo", PDF: "PDF", PRESENTATION: "PowerPoint", AUDIO: "Áudio", IMAGE: "Imagem", FILE: "Arquivo complementar", LINK: "Link externo" };
const ACCEPT: Record<string, string> = {
  VIDEO: ".mp4,.webm,.mov,.m4v", PDF: ".pdf", PRESENTATION: ".pptx,.ppt,.odp,.ppsx,.pps", AUDIO: ".mp3,.ogg,.wav,.m4a", IMAGE: ".png,.jpg,.jpeg,.webp",
  FILE: ".pdf,.docx,.doc,.odt,.rtf,.txt,.xlsx,.xls,.ods,.csv,.pptx,.ppt,.png,.jpg,.jpeg,.webp,.mp3",
};
const fmtSize = (b: number) => (b > 1e6 ? `${(b / 1e6).toFixed(1).replace(".", ",")} MB` : `${Math.ceil(b / 1e3)} KB`);
const fmtDur = (s: number) => `${Math.floor(s / 60)}min ${String(s % 60).padStart(2, "0")}s`;

// ------------------------------------------------------------ configurações da aula

export function LessonSettings({ courseId, lesson, siblings }: {
  courseId: string; siblings: { id: string; title: string }[];
  lesson: { id: string; title: string; summary: string | null; durationMinutes: number; isPreview: boolean; releaseType: string; releaseAt: Date | null; releaseDays: number | null; prerequisiteLessonId: string | null; module: string };
}) {
  const [release, setRelease] = useState(lesson.releaseType);
  const dt = lesson.releaseAt ? new Date(new Date(lesson.releaseAt).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "";
  return (
    <>
      <ActionForm action={updateLessonAction}>
        {(s) => (<>
          <input type="hidden" name="lessonId" value={lesson.id} /><input type="hidden" name="courseId" value={courseId} />
          <p className="text-xs text-muted">Módulo: {lesson.module}</p>
          <Field label="Título" name="title" error={s?.fieldErrors?.title}><Input name="title" defaultValue={lesson.title} /></Field>
          <Field label="Resumo" name="summary"><Textarea name="summary" rows={3} defaultValue={lesson.summary ?? ""} /></Field>
          <Field label="Duração estimada (min)" name="durationMinutes"><Input name="durationMinutes" type="number" min={0} defaultValue={lesson.durationMinutes} /></Field>
          <Field label="Liberação" name="releaseType">
            <Select name="releaseType" value={release} onChange={(e) => setRelease(e.target.value)}>
              <option value="IMMEDIATE">Imediata, ao matricular</option>
              <option value="DATE">Em uma data</option>
              <option value="DAYS_AFTER_ENROLL">Dias após a matrícula</option>
              <option value="AFTER_LESSON">Após concluir outra aula</option>
            </Select>
          </Field>
          {release === "DATE" && <Field label="Data e hora" name="releaseAt" error={s?.fieldErrors?.releaseAt}><Input name="releaseAt" type="datetime-local" defaultValue={dt} /></Field>}
          {release === "DAYS_AFTER_ENROLL" && <Field label="Dias após a matrícula" name="releaseDays" error={s?.fieldErrors?.releaseDays}><Input name="releaseDays" type="number" min={1} defaultValue={lesson.releaseDays ?? 7} /></Field>}
          {release === "AFTER_LESSON" && (
            <Field label="Aula pré-requisito" name="prerequisiteLessonId" error={s?.fieldErrors?.prerequisiteLessonId}>
              <Select name="prerequisiteLessonId" defaultValue={lesson.prerequisiteLessonId ?? ""}><option value="">Escolha…</option>{siblings.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</Select>
            </Field>
          )}
          <label className="flex items-center gap-3 text-sm"><input type="checkbox" name="isPreview" defaultChecked={lesson.isPreview} className="size-4 accent-[var(--brand)]" />Aula de demonstração (poderá aparecer na página de vendas)</label>
          <SubmitButton>Salvar aula</SubmitButton>
        </>)}
      </ActionForm>
      <div className="mt-6 border-t border-line pt-4">
        <ActionForm action={deleteLessonAction}>
          {() => <><input type="hidden" name="lessonId" value={lesson.id} /><input type="hidden" name="courseId" value={courseId} /><ConfirmButton message="Excluir esta aula e seus conteúdos? Os arquivos continuam na biblioteca.">Excluir aula</ConfirmButton></>}
        </ActionForm>
      </div>
    </>
  );
}

// ------------------------------------------------------------ lista de conteúdos

export function ItemList({ courseId, lessonId, items }: { courseId: string; lessonId: string; items: Item[] }) {
  const router = useRouter();
  const processing = items.some((i) => i.asset && (i.asset.status === "PROCESSING" || i.asset.status === "UPLOADING"));
  useEffect(() => {
    if (!processing) return;
    const t = setInterval(() => router.refresh(), 4000);
    return () => clearInterval(t);
  }, [processing, router]);

  if (items.length === 0) return <p className="rounded-xl border border-dashed border-line p-6 text-center text-sm text-muted">Nenhum conteúdo ainda. Adicione abaixo.</p>;
  const hidden = (itemId: string) => (<><input type="hidden" name="itemId" value={itemId} /><input type="hidden" name="courseId" value={courseId} /><input type="hidden" name="lessonId" value={lessonId} /></>);
  return (
    <ol className="space-y-3">
      {items.map((it, i) => (
        <li key={it.id} className="rounded-xl border border-line p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="brand">{TYPE_LABEL[it.type]}</Badge>
            <span className="min-w-0 flex-1 truncate font-medium">{it.title || (it.type === "TEXT" ? "Texto" : "")}</span>
            <form action={moveItemAction}>{hidden(it.id)}<input type="hidden" name="dir" value="up" /><button disabled={i === 0} aria-label="Subir" className="size-9 rounded-lg text-muted hover:bg-surface-2 disabled:opacity-30">↑</button></form>
            <form action={moveItemAction}>{hidden(it.id)}<input type="hidden" name="dir" value="down" /><button disabled={i === items.length - 1} aria-label="Descer" className="size-9 rounded-lg text-muted hover:bg-surface-2 disabled:opacity-30">↓</button></form>
          </div>
          <div className="mt-3"><ItemPreview it={it} /></div>
          <details className="mt-3">
            <summary className="cursor-pointer text-sm text-muted hover:text-ink">Opções</summary>
            <ActionForm action={updateItemAction} className="mt-3">
              {() => (<>
                {hidden(it.id)}
                <Field label="Título exibido" name="title"><Input name="title" defaultValue={it.title ?? ""} /></Field>
                {it.type === "TEXT" && <Field label="Texto" name="body"><Textarea name="body" rows={8} defaultValue={it.body ?? ""} /></Field>}
                {(it.type === "VIDEO" || it.type === "AUDIO") && <Field label="Percentual assistido para concluir" name="minWatchPercent"><Input name="minWatchPercent" type="number" min={10} max={100} defaultValue={it.minWatchPercent} /></Field>}
                <label className="flex items-center gap-3 text-sm"><input type="checkbox" name="required" defaultChecked={it.required} className="size-4 accent-[var(--brand)]" />Obrigatório para concluir a aula</label>
                {it.asset && <label className="flex items-center gap-3 text-sm"><input type="checkbox" name="allowDownload" defaultChecked={it.allowDownload} className="size-4 accent-[var(--brand)]" />Permitir download do arquivo original</label>}
                <div className="flex gap-2"><SubmitButton variant="secondary">Salvar</SubmitButton></div>
              </>)}
            </ActionForm>
            <ActionForm action={deleteItemAction} className="mt-2">{() => <>{hidden(it.id)}<ConfirmButton variant="secondary" message="Remover este conteúdo da aula?">Remover da aula</ConfirmButton></>}</ActionForm>
          </details>
        </li>
      ))}
    </ol>
  );
}

function ItemPreview({ it }: { it: Item }) {
  if (it.type === "TEXT") return <p className="line-clamp-3 whitespace-pre-line text-sm text-muted">{it.body}</p>;
  if (it.type === "LINK") return <a href={it.url ?? "#"} target="_blank" rel="noopener noreferrer" className="break-all text-sm text-brand underline">{it.url}</a>;
  if (it.type === "EMBED") return (
    <div className="space-y-2">
      {it.embed && <div className="aspect-video max-w-md overflow-hidden rounded-lg bg-black"><iframe src={it.embed} title={it.title ?? "Vídeo"} className="size-full" allow="encrypted-media; picture-in-picture; fullscreen" /></div>}
      <p className="text-xs text-muted">Vídeos externos não informam quanto o aluno assistiu: o aluno confirma a conclusão manualmente.</p>
    </div>
  );
  const a = it.asset;
  if (!a) return <p className="text-sm text-red-600">Arquivo removido.</p>;
  return (
    <div className="flex flex-wrap items-start gap-4 text-sm">
      {a.thumb && <img src={a.thumb} alt="" className="h-20 rounded border border-line bg-white" />}
      {it.type === "IMAGE" && a.src && <img src={a.src} alt="" className="h-20 rounded border border-line" />}
      {it.type === "VIDEO" && a.src && <video src={a.src} className="h-28 rounded bg-black" controls preload="metadata" />}
      {it.type === "AUDIO" && a.src && <audio src={a.src} controls preload="metadata" />}
      <div className="space-y-1">
        <p className="font-medium">{a.name}</p>
        <p className="text-muted">
          {fmtSize(a.size)}
          {a.pages ? ` · ${a.pages} ${it.type === "PRESENTATION" ? "slides" : "páginas"}` : ""}
          {a.duration ? ` · ${fmtDur(a.duration)}` : ""}
        </p>
        {a.status === "READY" && <Badge tone="green">Pronto</Badge>}
        {(a.status === "PROCESSING" || a.status === "UPLOADING") && <Badge tone="amber">{it.type === "PRESENTATION" ? "Convertendo slides…" : "Processando…"}</Badge>}
        {a.status === "FAILED" && <Badge tone="red">Falha: {a.error}</Badge>}
        {a.notes && <p className="max-w-xl text-xs text-amber-700 dark:text-amber-400">Limitações da conversão: {a.notes}</p>}
      </div>
    </div>
  );
}

// ------------------------------------------------------------ adicionar conteúdo

export function AddContent({ courseId, lessonId }: { courseId: string; lessonId: string }) {
  const [type, setType] = useState("TEXT");
  const needsFile = ["VIDEO", "PDF", "PRESENTATION", "AUDIO", "IMAGE", "FILE"].includes(type);
  return (
    <div>
      <h2 className="mb-3 text-lg font-semibold">Adicionar conteúdo</h2>
      <div className="mb-4 flex flex-wrap gap-2" role="tablist">
        {Object.entries(TYPE_LABEL).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={type === k} onClick={() => setType(k)}
            className={cx("rounded-full border px-3 py-1.5 text-sm", type === k ? "border-brand bg-brand-soft text-brand-strong dark:text-brand-accent" : "border-line hover:bg-surface-2")}>{l}</button>
        ))}
      </div>
      {needsFile ? <Uploader key={type} type={type} courseId={courseId} lessonId={lessonId} /> : (
        <ActionForm action={addItemAction} resetOnSuccess>
          {(s) => (<>
            <input type="hidden" name="type" value={type} /><input type="hidden" name="lessonId" value={lessonId} /><input type="hidden" name="courseId" value={courseId} />
            <Field label={type === "LINK" ? "Título do link" : "Título (opcional)"} name="title" error={s?.fieldErrors?.title}><Input name="title" /></Field>
            {type === "TEXT" && <Field label="Texto" name="body" error={s?.fieldErrors?.body}><Textarea name="body" rows={8} placeholder="Escreva o conteúdo da aula. Quebras de linha são preservadas." /></Field>}
            {type === "LINK" && <Field label="Endereço (https://…)" name="url" error={s?.fieldErrors?.url}><Input name="url" type="url" /></Field>}
            {type === "EMBED" && <Field label="Link do YouTube, Vimeo ou Panda Vídeo" name="url" error={s?.fieldErrors?.url} hint="No Panda Vídeo, use o link do player (começa com player-vz). Com a proteção ligada em Configurações, o aluno vê uma marca d'água com o nome e o e-mail dele. O progresso nesses vídeos é confirmado pelo aluno."><Input name="url" type="url" placeholder="https://www.youtube.com/watch?v=…" /></Field>}
            <SubmitButton>Adicionar</SubmitButton>
          </>)}
        </ActionForm>
      )}
    </div>
  );
}

function Uploader({ type, courseId, lessonId }: { type: string; courseId: string; lessonId: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState("");

  async function send() {
    const file = input.current?.files?.[0];
    if (!file) { setError("Escolha um arquivo."); return; }
    setError(null); setProgress(0);
    try {
      const r = await fetch("/api/arquivos/novo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: file.name, size: file.size }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("PUT", `/api/arquivos/${j.assetId}/enviar`);
        xhr.setRequestHeader("Content-Type", "application/octet-stream");
        xhr.upload.onprogress = (e) => e.lengthComputable && setProgress(Math.round((e.loaded / e.total) * 100));
        xhr.onload = () => (xhr.status < 300 ? resolve() : reject(new Error(JSON.parse(xhr.responseText || "{}").error ?? "Falha no envio.")));
        xhr.onerror = () => reject(new Error("Falha de conexão no envio."));
        xhr.send(file);
      });
      const fd = new FormData();
      fd.set("type", type); fd.set("assetId", j.assetId); fd.set("lessonId", lessonId); fd.set("courseId", courseId); if (title) fd.set("title", title);
      const res = await addItemAction(undefined, fd);
      if (res?.error) throw new Error(res.error);
      setProgress(null); setTitle(""); if (input.current) input.current.value = "";
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha no envio.");
      setProgress(null);
    }
  }

  return (
    <div className="space-y-4">
      {error && <Alert tone="error">{error}</Alert>}
      {type === "PRESENTATION" && <Alert>O arquivo original é preservado. Os slides são convertidos em imagens para navegação: animações, transições e mídias incorporadas não são reproduzidas, e você verá o aviso das limitações após a conversão.</Alert>}
      <Field label="Título exibido (opcional)" name="upTitle"><Input name="upTitle" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
      <Field label="Arquivo" name="file"><Input ref={input} name="file" type="file" accept={ACCEPT[type]} /></Field>
      {progress !== null && (
        <div aria-live="polite">
          <div className="h-2 rounded-full bg-surface-2"><div className="h-2 rounded-full bg-brand transition-all" style={{ width: `${progress}%` }} /></div>
          <p className="mt-1 text-xs text-muted">{progress < 100 ? `Enviando… ${progress}%` : "Concluindo…"}</p>
        </div>
      )}
      <Button type="button" onClick={send} disabled={progress !== null}>Enviar e adicionar</Button>
    </div>
  );
}
