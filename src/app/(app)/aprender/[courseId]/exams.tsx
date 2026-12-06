"use client";

import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/form";
import { startAttemptAction } from "@/app/actions/assessments";

type X = { id: string; title: string; kind: string; timeLimitMinutes: number | null; questionCount: number; passing: number; attemptsUsed: number; remaining: number; best: number | null; passed: boolean; open: string | null; blocked: string | null; canStart: boolean; lastAttemptId: string | null; maxAttempts: number };

export function ExamList({ exams, preview }: { exams: X[]; preview: boolean }) {
  return (
    <ul className="space-y-3">
      {exams.map((x) => (
        <li key={x.id} className="rounded-lg border border-line p-3">
          <div className="flex items-start justify-between gap-2">
            <p className="font-medium">{x.title}</p>
            {x.passed ? <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">Aprovado</span> : x.kind === "QUIZ" ? <span className="text-xs text-muted">Exercício</span> : null}
          </div>
          <p className="text-xs text-muted">{x.questionCount} questões · {x.timeLimitMinutes ? `${x.timeLimitMinutes} min` : "sem limite de tempo"} · mínimo {x.passing}% · {x.attemptsUsed} de {x.maxAttempts} tentativa(s)</p>
          {x.best !== null && <p className="mt-1 text-sm">Melhor nota: <strong>{x.best}%</strong>{x.lastAttemptId && <> · <Link href={`/aprender/prova/${x.lastAttemptId}`} className="text-brand hover:underline">ver resultado</Link></>}</p>}
          {preview ? <p className="mt-2 text-xs text-muted">Pré-visualização: provas são feitas pelos alunos matriculados.</p>
            : x.blocked ? <p className="mt-2 text-xs text-muted">{x.blocked}</p>
            : x.open ? <Link href={`/aprender/prova/${x.open}`} className="mt-2 inline-block text-sm font-semibold text-brand hover:underline">Continuar prova em andamento →</Link>
            : x.canStart ? (
              <ActionForm action={startAttemptAction} className="mt-2">
                {() => <><input type="hidden" name="examId" value={x.id} /><SubmitButton pendingText="Preparando…">{x.attemptsUsed ? "Nova tentativa" : "Iniciar prova"}</SubmitButton></>}
              </ActionForm>
            ) : null}
        </li>
      ))}
    </ul>
  );
}
