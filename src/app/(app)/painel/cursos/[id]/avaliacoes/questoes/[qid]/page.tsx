import Link from "next/link";
import { requireAuth } from "@/lib/auth/current";
import { getQuestion } from "@/server/assessments";
import { Card } from "@/components/ui";
import { QuestionForm } from "../../question-form";

export const metadata = { title: "Editar questão" };

export default async function EditQuestionPage({ params }: { params: Promise<{ id: string; qid: string }> }) {
  const ctx = await requireAuth();
  const { id, qid } = await params;
  const q = await getQuestion(ctx, qid);
  return (
    <div className="max-w-2xl space-y-3">
      <Link href={`/painel/cursos/${id}/avaliacoes`} className="text-sm text-brand hover:underline">← Avaliações</Link>
      <p className="text-sm text-muted">Mudar o gabarito não altera notas de tentativas já corrigidas.</p>
      <p className="mb-3 text-sm text-muted">As mudanças valem para as próximas tentativas. Provas já iniciadas ou entregues continuam com a versão anterior da questão.</p>
      <Card><QuestionForm courseId={id} question={q} /></Card>
    </div>
  );
}
