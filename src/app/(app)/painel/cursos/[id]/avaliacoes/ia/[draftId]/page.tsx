import Link from "next/link";
import { requireAuth } from "@/lib/auth/current";
import { getQuestionsDraft } from "@/server/ai/authoring";
import { discardDraftAction } from "@/app/actions/ai";
import { ApplyQuestionsForm } from "@/components/ai-forms";
import { ConfirmButton } from "@/components/form";
import { Alert, Badge, Card } from "@/components/ui";
import { formatDateTime } from "@/lib/format";

export const metadata = { title: "Revisar questões geradas" };
const TYPE = { SINGLE: "Uma correta", MULTIPLE: "Várias corretas", TRUE_FALSE: "V ou F" } as const;
const DIFF = ["", "Fácil", "Média", "Difícil"];

export default async function ReviewQuestionsPage({ params }: { params: Promise<{ id: string; draftId: string }> }) {
  const ctx = await requireAuth();
  const { id, draftId } = await params;
  const d = await getQuestionsDraft(ctx, draftId);
  const back = `/painel/cursos/${id}/avaliacoes`;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">Revisar questões geradas pela IA</h2>
          <p className="text-sm text-muted">Gerado em {formatDateTime(d.createdAt)}. Marque as questões aprovadas; depois você pode editá-las no banco.</p>
        </div>
        <Link href={back} className="text-sm text-brand hover:underline">Voltar às avaliações</Link>
      </div>
      {d.testMode && <Alert>Rascunho criado em modo de teste (sem IA).</Alert>}
      {d.dropped > 0 && <Alert>{d.dropped} questão(ões) foram descartadas automaticamente por estarem incoerentes (ex.: número errado de alternativas corretas).</Alert>}
      {d.status !== "PENDING_REVIEW" ? <Alert>Este rascunho já foi {d.status === "APPLIED" ? "aplicado" : "descartado"}.</Alert> : (
        <>
          <ApplyQuestionsForm draftId={draftId}>
            <ol className="space-y-3">
              {d.questions.map((q, i) => (
                <li key={i}>
                  <Card>
                    <label className="flex items-start gap-3">
                      <input type="checkbox" name="q" value={i} defaultChecked className="mt-1 size-5 accent-[var(--brand)]" />
                      <div className="min-w-0 flex-1 space-y-2">
                        <p className="whitespace-pre-line text-sm font-medium">{i + 1}. {q.statement}</p>
                        <ul className="space-y-0.5 text-sm">
                          {q.options.map((o, j) => <li key={j} className={o.correct ? "font-semibold text-emerald-700 dark:text-emerald-400" : "text-muted"}>{o.correct ? "✓" : "○"} {o.text}</li>)}
                        </ul>
                        {q.explanation && <p className="text-xs text-muted"><strong>Justificativa:</strong> {q.explanation}</p>}
                        <div className="flex flex-wrap gap-1"><Badge>{TYPE[q.type]}</Badge><Badge>{DIFF[q.difficulty] ?? "Média"}</Badge>{q.tags.map((t) => <Badge key={t} tone="brand">{t}</Badge>)}{q.source && <Badge tone="gray">Fonte: {q.source}</Badge>}</div>
                      </div>
                    </label>
                  </Card>
                </li>
              ))}
            </ol>
          </ApplyQuestionsForm>
          <form action={discardDraftAction}><input type="hidden" name="draftId" value={draftId} /><ConfirmButton variant="secondary" message="Descartar todas as questões deste rascunho?">Descartar rascunho</ConfirmButton></form>
        </>
      )}
    </div>
  );
}
