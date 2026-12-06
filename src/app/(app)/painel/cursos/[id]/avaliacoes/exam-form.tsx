"use client";

import { ActionForm, SubmitButton } from "@/components/form";
import { Field, Input, Select, Textarea } from "@/components/ui";
import { createExamAction, updateExamAction } from "@/app/actions/assessments";

type E = { id: string; title: string; instructions: string | null; kind: string; timeLimitMinutes: number | null; maxAttempts: number; passingGrade: number | null; drawCount: number | null; minProgressPercent: number; shuffle: boolean; showAnswers: boolean };

export function ExamForm({ courseId, exam, defaultPassing }: { courseId: string; exam?: E; defaultPassing: number }) {
  return (
    <ActionForm action={exam ? updateExamAction : createExamAction}>
      {(s) => {
        const e = s?.fieldErrors;
        return (
          <>
            <input type="hidden" name="courseId" value={courseId} />
            {exam && <input type="hidden" name="examId" value={exam.id} />}
            <Field label="Título" name="title" error={e?.title}><Input id="title" name="title" defaultValue={exam?.title ?? "Prova final"} required /></Field>
            <Field label="Tipo" name="kind"><Select id="kind" name="kind" defaultValue={exam?.kind ?? "FINAL"}><option value="FINAL">Prova final (conta para a conclusão)</option><option value="QUIZ">Exercício (não conta)</option></Select></Field>
            <Field label="Instruções" name="instructions"><Textarea id="instructions" name="instructions" rows={3} defaultValue={exam?.instructions ?? ""} /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Tempo (minutos)" name="timeLimitMinutes" error={e?.timeLimitMinutes} hint="Vazio = sem limite"><Input id="timeLimitMinutes" name="timeLimitMinutes" inputMode="numeric" defaultValue={exam?.timeLimitMinutes ?? 30} /></Field>
              <Field label="Tentativas" name="maxAttempts" error={e?.maxAttempts}><Input id="maxAttempts" name="maxAttempts" type="number" min={1} max={20} defaultValue={exam?.maxAttempts ?? 2} /></Field>
              <Field label="Nota mínima (%)" name="passingGrade" error={e?.passingGrade} hint={`Vazio = ${defaultPassing}% (padrão do curso)`}><Input id="passingGrade" name="passingGrade" inputMode="numeric" defaultValue={exam?.passingGrade ?? ""} /></Field>
              <Field label="Sortear quantas questões" name="drawCount" error={e?.drawCount} hint="Vazio = todas as questões da prova"><Input id="drawCount" name="drawCount" inputMode="numeric" defaultValue={exam?.drawCount ?? ""} /></Field>
              <Field label="Liberar com progresso de (%)" name="minProgressPercent" error={e?.minProgressPercent}><Input id="minProgressPercent" name="minProgressPercent" type="number" min={0} max={100} defaultValue={exam?.minProgressPercent ?? 100} /></Field>
            </div>
            <label className="flex items-center gap-3 text-sm"><input type="checkbox" name="shuffle" defaultChecked={exam?.shuffle ?? true} className="size-4 accent-[var(--brand)]" />Embaralhar questões e alternativas</label>
            <label className="flex items-center gap-3 text-sm"><input type="checkbox" name="showAnswers" defaultChecked={exam?.showAnswers ?? true} className="size-4 accent-[var(--brand)]" />Mostrar gabarito ao aluno depois do envio</label>
            <SubmitButton>{exam ? "Salvar configurações" : "Criar prova"}</SubmitButton>
          </>
        );
      }}
    </ActionForm>
  );
}
