import Link from "next/link";
import { requireAuth } from "@/lib/auth/current";
import { AppError } from "@/lib/errors";
import { getAttempt } from "@/server/assessments";
import { formatDateTime } from "@/lib/format";
import { Alert, Card, EmptyState } from "@/components/ui";
import { ExamRunner } from "./runner";

export const metadata = { title: "Prova" };
export const dynamic = "force-dynamic";

export default async function AttemptPage({ params }: { params: Promise<{ attemptId: string }> }) {
  const ctx = await requireAuth();
  const { attemptId } = await params;
  let d: Awaited<ReturnType<typeof getAttempt>>;
  try { d = await getAttempt(ctx, attemptId); } catch (e) { if (e instanceof AppError) return <EmptyState title="Prova indisponível">{e.message}</EmptyState>; throw e; }
  const { attempt: a, exam, course, questions } = d;
  const finished = a.status !== "IN_PROGRESS";
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <nav className="text-sm text-muted"><Link href={`/aprender/${course.id}`} className="hover:text-brand">{course.title}</Link></nav>
      <header>
        <h1 className="text-2xl font-bold tracking-tight">{exam.title}</h1>
        <p className="text-sm text-muted">Tentativa {a.number} · nota mínima {exam.passing}%</p>
      </header>
      {finished ? (
        <>
          <Card className={a.passed ? "border-emerald-300 dark:border-emerald-800" : "border-red-300 dark:border-red-900"}>
            <p className="text-sm text-muted">{a.status === "EXPIRED" ? "Tempo esgotado: as respostas salvas foram corrigidas." : `Enviada em ${formatDateTime(a.submittedAt)}`}</p>
            <p className="mt-1 text-4xl font-extrabold">{a.score}%</p>
            <p className={`font-semibold ${a.passed ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}`}>{a.passed ? "Aprovado" : "Não atingiu a nota mínima"}</p>
            <p className="mt-2 text-sm text-muted">{questions.filter((q) => q.correct).length} de {questions.length} questão(ões) corretas.</p>
            <Link href={`/aprender/${course.id}`} className="mt-3 inline-block text-sm font-semibold text-brand hover:underline">Voltar ao curso</Link>
          </Card>
          {exam.showAnswers ? questions.map((q, i) => (
            <Card key={q.id} className="space-y-2">
              <p className="font-medium"><span className="text-muted">{i + 1}.</span> <span className="whitespace-pre-line">{q.statement}</span></p>
              <ul className="space-y-1 text-sm">
                {q.options.map((o) => {
                  const chosen = q.selected.includes(o.id);
                  const right = "isCorrect" in o && o.isCorrect;
                  return <li key={o.id} className={`rounded-lg border px-3 py-2 ${right ? "border-emerald-400 bg-emerald-50 dark:bg-emerald-950/40" : chosen ? "border-red-300 bg-red-50 dark:bg-red-950/30" : "border-line"}`}>{right ? "✓ " : chosen ? "✗ " : ""}{o.text}{chosen && <span className="ml-1 text-xs text-muted">(sua resposta)</span>}</li>;
                })}
              </ul>
              {q.explanation && <p className="text-sm text-muted"><strong>Comentário:</strong> {q.explanation}</p>}
            </Card>
          )) : <Alert>O gabarito desta prova não é exibido.</Alert>}
        </>
      ) : (
        <>
          {exam.instructions && <Card><p className="whitespace-pre-line text-sm">{exam.instructions}</p></Card>}
          <ExamRunner attemptId={a.id} deadline={a.deadline?.toISOString() ?? null} questions={questions.map((q) => ({ id: q.id, type: q.type, statement: q.statement, options: q.options.map((o) => ({ id: o.id, text: o.text })), selected: q.selected }))} />
        </>
      )}
    </div>
  );
}
