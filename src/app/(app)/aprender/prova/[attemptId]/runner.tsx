"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button, Card, cx } from "@/components/ui";
import { saveAnswerAction, submitAttemptAction } from "@/app/actions/assessments";

type Q = { id: string; type: string; statement: string; options: { id: string; text: string }[]; selected: string[] };

function remaining(deadline: string | null) {
  return deadline ? Math.max(0, Math.floor((new Date(deadline).getTime() - Date.now()) / 1000)) : null;
}

export function ExamRunner({ attemptId, deadline, questions }: { attemptId: string; deadline: string | null; questions: Q[] }) {
  const router = useRouter();
  const [answers, setAnswers] = useState<Record<string, string[]>>(() => Object.fromEntries(questions.map((q) => [q.id, q.selected])));
  const [saving, setSaving] = useState<Record<string, "ok" | "saving" | "error">>({});
  const [left, setLeft] = useState(() => remaining(deadline));
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const submitted = useRef(false);

  const submit = useCallback(async () => {
    if (submitted.current) return;
    submitted.current = true;
    setSending(true);
    const r = await submitAttemptAction(attemptId);
    if (r?.error) { setError(r.error); submitted.current = false; setSending(false); return; }
    router.refresh();
  }, [attemptId, router]);

  useEffect(() => {
    if (!deadline) return;
    const t = setInterval(() => {
      const l = remaining(deadline);
      setLeft(l);
      if (l === 0) { clearInterval(t); void submit(); }
    }, 1000);
    return () => clearInterval(t);
  }, [deadline, submit]);

  async function choose(q: Q, optionId: string) {
    const prev = answers[q.id] ?? [];
    const next = q.type === "MULTIPLE" ? (prev.includes(optionId) ? prev.filter((x) => x !== optionId) : [...prev, optionId]) : [optionId];
    setAnswers((a) => ({ ...a, [q.id]: next }));
    setSaving((s) => ({ ...s, [q.id]: "saving" }));
    const r = await saveAnswerAction(attemptId, q.id, next);
    setSaving((s) => ({ ...s, [q.id]: r?.error ? "error" : "ok" }));
    if (r?.error) setError(r.error);
  }

  const answered = questions.filter((q) => (answers[q.id] ?? []).length).length;
  const mm = left !== null ? `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}` : null;

  return (
    <div className="space-y-4">
      <div className="sticky top-0 z-10 -mx-4 flex flex-wrap items-center gap-3 border-b border-line bg-bg/95 px-4 py-2 backdrop-blur">
        <span className="text-sm">{answered} de {questions.length} respondidas</span>
        {mm && <span className={cx("ml-auto rounded-full px-3 py-1 font-mono text-sm font-semibold tabular-nums", left! < 60 ? "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300" : "bg-surface-2")} role="timer" aria-label="Tempo restante">⏱ {mm}</span>}
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      {questions.map((q, i) => (
        <Card key={q.id} className="space-y-3">
          <div className="flex items-start gap-2">
            <p className="flex-1 font-medium"><span className="text-muted">{i + 1}.</span> <span className="whitespace-pre-line">{q.statement}</span></p>
            <span className="text-xs text-muted">{saving[q.id] === "saving" ? "salvando…" : saving[q.id] === "ok" ? "salvo" : saving[q.id] === "error" ? "não salvo" : ""}</span>
          </div>
          {q.type === "MULTIPLE" && <p className="text-xs text-muted">Marque todas as alternativas corretas.</p>}
          <div className="space-y-2" role={q.type === "MULTIPLE" ? "group" : "radiogroup"} aria-label={`Alternativas da questão ${i + 1}`}>
            {q.options.map((o, k) => {
              const on = (answers[q.id] ?? []).includes(o.id);
              return (
                <label key={o.id} className={cx("flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 text-sm", on ? "border-brand bg-brand-soft/50" : "border-line hover:bg-surface-2")}>
                  <input type={q.type === "MULTIPLE" ? "checkbox" : "radio"} name={`q_${q.id}`} checked={on} onChange={() => choose(q, o.id)} disabled={sending} className="mt-0.5 size-4 shrink-0 accent-[var(--brand)]" />
                  <span><span className="font-semibold text-muted">{q.type === "TRUE_FALSE" ? "" : `${String.fromCharCode(65 + k)}) `}</span>{o.text}</span>
                </label>
              );
            })}
          </div>
        </Card>
      ))}
      <Card className="flex flex-wrap items-center gap-3">
        <p className="flex-1 text-sm text-muted">{answered < questions.length ? `Faltam ${questions.length - answered} questão(ões). Questões em branco contam como erradas.` : "Todas as questões respondidas."}</p>
        <Button disabled={sending} onClick={() => { if (window.confirm("Enviar a prova para correção? Depois de enviar não é possível alterar as respostas.")) void submit(); }}>{sending ? "Corrigindo…" : "Enviar prova"}</Button>
      </Card>
    </div>
  );
}
