"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { ActionForm, ConfirmButton, SubmitButton } from "@/components/form";
import { Alert, Badge, Card, Input, cx } from "@/components/ui";
import { addLessonAction, addModuleAction, deleteModuleAction, reorderOutlineAction, updateModuleAction } from "@/app/actions/courses";

type L = { id: string; title: string; items: number; durationMinutes: number; releaseType: string; pending: boolean };
type M = { id: string; title: string; lessons: L[] };
type Drag = { kind: "lesson"; id: string } | { kind: "module"; id: string } | null;

const RELEASE: Record<string, string> = { IMMEDIATE: "", DATE: "Data programada", DAYS_AFTER_ENROLL: "Liberação por dias", AFTER_LESSON: "Com pré-requisito" };

export function OutlineEditor({ courseId, initial }: { courseId: string; initial: M[] }) {
  const [mods, setMods] = useState(initial);
  const [drag, setDrag] = useState<Drag>(null);
  const [over, setOver] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  useEffect(() => setMods(initial), [initial]);

  function persist(next: M[]) {
    const prev = mods;
    setMods(next);
    setError(null);
    start(async () => {
      const r = await reorderOutlineAction(courseId, next.map((m) => ({ moduleId: m.id, lessonIds: m.lessons.map((l) => l.id) })));
      if (r?.error) { setError(r.error); setMods(prev); }
    });
  }

  function moveLesson(lessonId: string, toModule: string, beforeLesson: string | null) {
    const lesson = mods.flatMap((m) => m.lessons).find((l) => l.id === lessonId);
    if (!lesson || lessonId === beforeLesson) return;
    const next = mods.map((m) => ({ ...m, lessons: m.lessons.filter((l) => l.id !== lessonId) }));
    const target = next.find((m) => m.id === toModule)!;
    const idx = beforeLesson ? target.lessons.findIndex((l) => l.id === beforeLesson) : -1;
    if (idx < 0) target.lessons.push(lesson); else target.lessons.splice(idx, 0, lesson);
    persist(next);
  }

  function moveModule(id: string, beforeId: string | null) {
    if (id === beforeId) return;
    const m = mods.find((x) => x.id === id)!;
    const rest = mods.filter((x) => x.id !== id);
    const idx = beforeId ? rest.findIndex((x) => x.id === beforeId) : -1;
    if (idx < 0) rest.push(m); else rest.splice(idx, 0, m);
    persist(rest);
  }

  function step(kind: "module" | "lesson", id: string, dir: -1 | 1) {
    if (kind === "module") {
      const i = mods.findIndex((m) => m.id === id), j = i + dir;
      if (j < 0 || j >= mods.length) return;
      const next = [...mods]; [next[i], next[j]] = [next[j], next[i]]; persist(next);
    } else {
      const next = mods.map((m) => ({ ...m, lessons: [...m.lessons] }));
      const mi = next.findIndex((m) => m.lessons.some((l) => l.id === id));
      const li = next[mi].lessons.findIndex((l) => l.id === id);
      const lj = li + dir;
      if (lj >= 0 && lj < next[mi].lessons.length) {
        [next[mi].lessons[li], next[mi].lessons[lj]] = [next[mi].lessons[lj], next[mi].lessons[li]];
      } else if (next[mi + dir]) {
        const [l] = next[mi].lessons.splice(li, 1);
        if (dir < 0) next[mi + dir].lessons.push(l); else next[mi + dir].lessons.unshift(l);
      } else return;
      persist(next);
    }
  }

  const total = mods.reduce((s, m) => s + m.lessons.length, 0);
  const minutes = mods.reduce((s, m) => s + m.lessons.reduce((a, l) => a + l.durationMinutes, 0), 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
        <span>{mods.length} módulo(s) · {total} aula(s) · {Math.round(minutes / 6) / 10} h de conteúdo estimado</span>
        <span>{pending ? "Salvando ordem…" : "Arraste aulas e módulos para reorganizar, ou use as setas."}</span>
      </div>
      {error && <Alert tone="error">{error}</Alert>}

      {mods.map((m, mi) => (
        <Card key={m.id}
          className={cx("p-0", over === `m:${m.id}` && drag?.kind === "module" && "ring-2 ring-brand")}
          onDragOver={(e) => { if (drag) { e.preventDefault(); setOver(`m:${m.id}`); } }}
          onDragLeave={() => setOver(null)}
          onDrop={(e) => { e.preventDefault(); setOver(null); if (drag?.kind === "module") moveModule(drag.id, m.id); else if (drag?.kind === "lesson") moveLesson(drag.id, m.id, null); setDrag(null); }}>
          <div className="flex items-center gap-2 border-b border-line p-3" draggable onDragStart={() => setDrag({ kind: "module", id: m.id })} onDragEnd={() => setDrag(null)}>
            <span className="cursor-grab select-none px-1 text-muted" aria-hidden title="Arrastar módulo">⠿</span>
            <ModuleTitle courseId={courseId} module={m} index={mi + 1} />
            <div className="ml-auto flex shrink-0 items-center gap-1">
              <IconBtn label="Subir módulo" onClick={() => step("module", m.id, -1)} disabled={mi === 0}>↑</IconBtn>
              <IconBtn label="Descer módulo" onClick={() => step("module", m.id, 1)} disabled={mi === mods.length - 1}>↓</IconBtn>
              {m.lessons.length === 0 && (
                <ActionForm action={deleteModuleAction} className="!space-y-0">
                  {() => <><input type="hidden" name="moduleId" value={m.id} /><input type="hidden" name="courseId" value={courseId} /><ConfirmButton variant="secondary" message="Excluir este módulo vazio?">Excluir</ConfirmButton></>}
                </ActionForm>
              )}
            </div>
          </div>
          <ul className="divide-y divide-line">
            {m.lessons.map((l, li) => (
              <li key={l.id} draggable
                onDragStart={(e) => { e.stopPropagation(); setDrag({ kind: "lesson", id: l.id }); }}
                onDragEnd={() => setDrag(null)}
                onDragOver={(e) => { if (drag?.kind === "lesson") { e.preventDefault(); e.stopPropagation(); setOver(`l:${l.id}`); } }}
                onDrop={(e) => { if (drag?.kind === "lesson") { e.preventDefault(); e.stopPropagation(); setOver(null); moveLesson(drag.id, m.id, l.id); setDrag(null); } }}
                className={cx("flex items-center gap-2 px-3 py-2.5", over === `l:${l.id}` && "border-t-2 border-t-brand", drag?.id === l.id && "opacity-50")}>
                <span className="cursor-grab select-none px-1 text-muted" aria-hidden title="Arrastar aula">⠿</span>
                <span className="w-8 shrink-0 text-xs text-muted">{mi + 1}.{li + 1}</span>
                <Link href={`/painel/cursos/${courseId}/aulas/${l.id}`} className="min-w-0 flex-1 truncate font-medium hover:text-brand">{l.title}</Link>
                <span className="hidden shrink-0 items-center gap-1 sm:flex">
                  {l.items === 0 ? <Badge tone="amber">Sem conteúdo</Badge> : <Badge>{l.items} conteúdo(s)</Badge>}
                  {l.pending && <Badge tone="amber">Processando</Badge>}
                  {RELEASE[l.releaseType] && <Badge tone="brand">{RELEASE[l.releaseType]}</Badge>}
                  {l.durationMinutes > 0 && <span className="text-xs text-muted">{l.durationMinutes} min</span>}
                </span>
                <IconBtn label="Subir aula" onClick={() => step("lesson", l.id, -1)} disabled={mi === 0 && li === 0}>↑</IconBtn>
                <IconBtn label="Descer aula" onClick={() => step("lesson", l.id, 1)} disabled={mi === mods.length - 1 && li === m.lessons.length - 1}>↓</IconBtn>
              </li>
            ))}
          </ul>
          <ActionForm action={addLessonAction} className="flex gap-2 !space-y-0 border-t border-line p-3">
            {() => (<>
              <input type="hidden" name="moduleId" value={m.id} />
              <Input name="title" placeholder="Título da nova aula" aria-label="Título da nova aula" required />
              <SubmitButton variant="secondary" pendingText="…">Adicionar aula</SubmitButton>
            </>)}
          </ActionForm>
        </Card>
      ))}

      <Card>
        <ActionForm action={addModuleAction} resetOnSuccess className="flex gap-2 !space-y-0">
          {() => (<>
            <input type="hidden" name="courseId" value={courseId} />
            <Input name="title" placeholder="Título do novo módulo" aria-label="Título do novo módulo" required />
            <SubmitButton pendingText="…">Adicionar módulo</SubmitButton>
          </>)}
        </ActionForm>
      </Card>
    </div>
  );
}

function IconBtn({ children, label, ...p }: React.ComponentProps<"button"> & { label: string }) {
  return <button type="button" aria-label={label} title={label} className="inline-flex size-9 items-center justify-center rounded-lg text-muted hover:bg-surface-2 hover:text-ink disabled:opacity-30" {...p}>{children}</button>;
}

function ModuleTitle({ courseId, module, index }: { courseId: string; module: M; index: number }) {
  const [edit, setEdit] = useState(false);
  if (!edit) return <button type="button" onClick={() => setEdit(true)} className="min-w-0 truncate text-left font-semibold hover:text-brand" title="Renomear módulo">Módulo {index}: {module.title}</button>;
  return (
    <ActionForm action={async (s, fd) => { const r = await updateModuleAction(s, fd); if (r?.ok) setEdit(false); return r; }} className="flex flex-1 gap-2 !space-y-0">
      {() => (<>
        <input type="hidden" name="moduleId" value={module.id} /><input type="hidden" name="courseId" value={courseId} />
        <Input name="title" defaultValue={module.title} autoFocus aria-label="Título do módulo" />
        <SubmitButton variant="secondary">Salvar</SubmitButton>
      </>)}
    </ActionForm>
  );
}
