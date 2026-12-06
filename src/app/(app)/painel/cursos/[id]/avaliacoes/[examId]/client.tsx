"use client";

import { ActionForm, ConfirmButton, SubmitButton } from "@/components/form";
import { Input } from "@/components/ui";
import { deleteExamAction, examQuestionsAction, examStatusAction } from "@/app/actions/assessments";

export function ExamStatusBar({ courseId, examId, status, hasAttempts }: { courseId: string; examId: string; status: string; hasAttempts: boolean }) {
  const hidden = <><input type="hidden" name="courseId" value={courseId} /><input type="hidden" name="examId" value={examId} /></>;
  const go = (s: string, label: string, v: "primary" | "secondary" = "secondary") => (
    <ActionForm action={examStatusAction}>{() => <>{hidden}<input type="hidden" name="status" value={s} /><SubmitButton variant={v}>{label}</SubmitButton></>}</ActionForm>
  );
  return (
    <div className="flex flex-wrap items-start gap-2">
      {status !== "PUBLISHED" && go("PUBLISHED", "Publicar", "primary")}
      {status === "PUBLISHED" && !hasAttempts && go("DRAFT", "Voltar para rascunho")}
      {status !== "ARCHIVED" && go("ARCHIVED", "Arquivar")}
      {!hasAttempts && <ActionForm action={deleteExamAction}>{() => <>{hidden}<ConfirmButton message="Excluir esta prova?">Excluir</ConfirmButton></>}</ActionForm>}
    </div>
  );
}

type B = { id: string; statement: string; type: string; difficulty: number; active: boolean; tags: string[] };

export function QuestionPicker({ courseId, examId, bank, selected }: { courseId: string; examId: string; bank: B[]; selected: Record<string, number> }) {
  return (
    <ActionForm action={examQuestionsAction}>
      {() => (
        <>
          <input type="hidden" name="courseId" value={courseId} /><input type="hidden" name="examId" value={examId} />
          <ul className="max-h-[60vh] divide-y divide-line overflow-auto rounded-lg border border-line">
            {bank.map((q, i) => (
              <li key={q.id} className={`flex items-start gap-3 px-3 py-2 ${q.active ? "" : "opacity-60"}`}>
                <input type="checkbox" name="q" value={q.id} defaultChecked={q.id in selected} disabled={!q.active && !(q.id in selected)} aria-label={`Incluir questão ${i + 1}`} className="mt-1 size-4 shrink-0 accent-[var(--brand)]" />
                <p className="min-w-0 flex-1 text-sm">{i + 1}. {q.statement}{!q.active && <span className="text-xs text-muted"> (arquivada)</span>}</p>
                <label className="flex shrink-0 items-center gap-1 text-xs text-muted">peso<Input name={`pts_${q.id}`} type="number" min={1} max={100} defaultValue={selected[q.id] ?? 1} className="!min-h-8 w-16 !py-1" /></label>
              </li>
            ))}
          </ul>
          <SubmitButton>Salvar questões da prova</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}
