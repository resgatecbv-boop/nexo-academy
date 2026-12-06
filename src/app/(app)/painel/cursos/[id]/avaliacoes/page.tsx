import Link from "next/link";
import { requireAuth } from "@/lib/auth/current";
import { listExams, listQuestions } from "@/server/assessments";
import { getCourseForEdit } from "@/server/courses";
import { DEFAULT_PASSING_GRADE } from "@/server/completion";
import { toggleQuestionAction } from "@/app/actions/assessments";
import { Alert, Badge, Card, EmptyState } from "@/components/ui";
import { QuestionForm } from "./question-form";
import { ExamForm } from "./exam-form";

export const metadata = { title: "Avaliações do curso" };
const TYPE = { SINGLE: "Uma correta", MULTIPLE: "Várias corretas", TRUE_FALSE: "V ou F" } as const;
const DIFF = ["", "Fácil", "Média", "Difícil"];

export default async function AssessmentsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ questao?: string }> }) {
  const ctx = await requireAuth();
  const { id } = await params;
  const sp = await searchParams;
  const [course, exams, questions] = await Promise.all([getCourseForEdit(ctx, id), listExams(ctx, id), listQuestions(ctx, id)]);
  return (
    <div className="space-y-6">
      {sp.questao && <Alert tone="success">Questão salva.</Alert>}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_400px]">
        <Card className="p-0">
          <div className="border-b border-line px-4 py-3"><h2 className="font-semibold">Provas e exercícios</h2>
            <p className="text-sm text-muted">Provas finais publicadas são exigidas para concluir o curso{course.requiresPractical ? ", junto com a avaliação prática" : ""}{course.certificateEnabled ? " e emitir o certificado" : ""}.</p></div>
          {exams.length === 0 ? <div className="p-4"><EmptyState title="Nenhuma prova criada">Crie a prova ao lado e depois escolha as questões do banco.</EmptyState></div> : (
            <ul className="divide-y divide-line">
              {exams.map((x) => (
                <li key={x.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <Link href={`/painel/cursos/${id}/avaliacoes/${x.id}`} className="font-medium hover:text-brand">{x.title}</Link>
                    <p className="text-xs text-muted">{x.kind === "FINAL" ? "Prova final" : "Exercício"} · {x._count.questions} questão(ões){x.drawCount ? `, sorteia ${x.drawCount}` : ""} · {x.timeLimitMinutes ? `${x.timeLimitMinutes} min` : "sem limite de tempo"} · {x._count.attempts} tentativa(s)</p>
                  </div>
                  <Badge tone={x.status === "PUBLISHED" ? "green" : x.status === "DRAFT" ? "amber" : "gray"}>{x.status === "PUBLISHED" ? "Publicada" : x.status === "DRAFT" ? "Rascunho" : "Arquivada"}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card className="h-fit"><h2 className="mb-3 font-semibold">Nova prova</h2><ExamForm courseId={id} defaultPassing={course.minGrade ?? DEFAULT_PASSING_GRADE} /></Card>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_400px]">
        <Card className="p-0">
          <div className="border-b border-line px-4 py-3"><h2 className="font-semibold">Banco de questões do curso</h2><p className="text-sm text-muted">{questions.length} questão(ões). Questões arquivadas não entram em novos sorteios.</p></div>
          {questions.length === 0 ? <div className="p-4"><EmptyState title="Banco vazio">Cadastre as questões ao lado.</EmptyState></div> : (
            <ol className="divide-y divide-line">
              {questions.map((q, i) => (
                <li key={q.id} className={`px-4 py-3 ${q.active ? "" : "opacity-60"}`}>
                  <div className="flex flex-wrap items-start gap-2">
                    <span className="text-sm text-muted">{i + 1}.</span>
                    <p className="min-w-0 flex-1 whitespace-pre-line text-sm">{q.statement}</p>
                    <Link href={`/painel/cursos/${id}/avaliacoes/questoes/${q.id}`} className="text-sm text-brand hover:underline">Editar</Link>
                    <form action={toggleQuestionAction}><input type="hidden" name="courseId" value={id} /><input type="hidden" name="questionId" value={q.id} /><input type="hidden" name="active" value={q.active ? "0" : "1"} /><button className="text-sm text-muted hover:text-ink">{q.active ? "Arquivar" : "Reativar"}</button></form>
                  </div>
                  <ul className="mt-1 ml-5 space-y-0.5 text-xs">
                    {q.options.map((o) => <li key={o.id} className={o.correct ? "font-semibold text-emerald-700 dark:text-emerald-400" : "text-muted"}>{o.correct ? "✓" : "○"} {o.text}</li>)}
                  </ul>
                  <div className="mt-1 ml-5 flex flex-wrap gap-1"><Badge>{TYPE[q.type]}</Badge><Badge>{DIFF[q.difficulty]}</Badge>{q.tags.map((t) => <Badge key={t} tone="brand">{t}</Badge>)}{q._count.examQuestions > 0 && <Badge tone="green">em {q._count.examQuestions} prova(s)</Badge>}</div>
                </li>
              ))}
            </ol>
          )}
        </Card>
        <Card className="h-fit"><h2 className="mb-3 font-semibold">Nova questão</h2><QuestionForm courseId={id} /></Card>
      </div>
    </div>
  );
}
