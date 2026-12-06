import Link from "next/link";
import { requireAuth } from "@/lib/auth/current";
import { getExamForEdit } from "@/server/assessments";
import { Badge, Card } from "@/components/ui";
import { ExamForm } from "../exam-form";
import { ExamStatusBar, QuestionPicker } from "./client";

export const metadata = { title: "Prova" };

export default async function ExamEditPage({ params }: { params: Promise<{ id: string; examId: string }> }) {
  const ctx = await requireAuth();
  const { id, examId } = await params;
  const d = await getExamForEdit(ctx, examId);
  const selected = Object.fromEntries(d.questions.map((q) => [q.questionId, q.points]));
  return (
    <div className="space-y-4">
      <Link href={`/painel/cursos/${id}/avaliacoes`} className="text-sm text-brand hover:underline">← Avaliações</Link>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-xl font-bold">{d.exam.title}</h2>
        <Badge tone={d.exam.status === "PUBLISHED" ? "green" : d.exam.status === "DRAFT" ? "amber" : "gray"}>{d.exam.status === "PUBLISHED" ? "Publicada" : d.exam.status === "DRAFT" ? "Rascunho" : "Arquivada"}</Badge>
        <span className="text-sm text-muted">Nota mínima: {d.passing}%</span>
        <div className="ml-auto"><ExamStatusBar courseId={id} examId={examId} status={d.exam.status} hasAttempts={d.stats.attempts > 0} /></div>
      </div>
      {d.stats.attempts > 0 && <p className="text-sm text-muted">{d.stats.attempts} tentativa(s) enviada(s) · média {d.stats.avg}% · {d.stats.passed} aprovação(ões)</p>}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_400px]">
        <Card>
          <h3 className="mb-1 font-semibold">Questões da prova</h3>
          <p className="mb-3 text-sm text-muted">Marque as questões do banco e defina o peso de cada uma. {d.exam.drawCount ? `A cada tentativa são sorteadas ${d.exam.drawCount}.` : "Todas as marcadas entram em cada tentativa."}</p>
          {d.bank.length === 0 ? <p className="text-sm text-muted">O banco de questões do curso está vazio. <Link href={`/painel/cursos/${id}/avaliacoes`} className="text-brand hover:underline">Cadastre questões</Link>.</p>
            : <QuestionPicker courseId={id} examId={examId} bank={d.bank} selected={selected} />}
        </Card>
        <Card className="h-fit"><h3 className="mb-3 font-semibold">Configurações</h3><ExamForm courseId={id} exam={d.exam} defaultPassing={d.course.minGrade ?? 70} /></Card>
      </div>
    </div>
  );
}
