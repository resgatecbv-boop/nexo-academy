import { requirePermission } from "@/lib/auth/current";
import { formatCurrency, formatDate } from "@/lib/format";
import { myPlan } from "@/server/saas/plans";
import { Alert, Card, PageHeader, Table, Td, Th } from "@/components/ui";
import { RequestPlanButton } from "@/components/saas-forms";
import { InvoiceBadge, PlanFeatures, priceLabel, SubBadge, UsageBars } from "@/components/saas-ui";

export const metadata = { title: "Meu plano" };

export default async function MyPlanPage() {
  const ctx = await requirePermission("company.settings");
  const { sub, rows, invoices, plans } = await myPlan(ctx);
  const now = new Date();
  return (
    <>
      <PageHeader title="Meu plano" description="Plano contratado com a plataforma, consumo atual e faturas." actions={sub ? <span className="self-center"><SubBadge status={sub.status} /></span> : undefined} />
      {!sub && <div className="mb-4"><Alert>Esta empresa está em uso interno da plataforma, sem limites de plano.</Alert></div>}
      {sub?.status === "PAST_DUE" && <div className="mb-4"><Alert tone="error">Há fatura em atraso. Regularize com a administração da plataforma para evitar a suspensão do ambiente.</Alert></div>}
      {sub?.status === "CANCELLED" && <div className="mb-4"><Alert tone="error">Assinatura cancelada: os dados estão preservados, mas novos alunos, cursos e arquivos estão bloqueados.</Alert></div>}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-3">
          <h2 className="text-lg font-semibold">{sub ? sub.plan.name : "Uso interno"}</h2>
          {sub && <p className="text-sm">{priceLabel(sub.plan)} · período atual de {formatDate(sub.currentPeriodStart)} a {formatDate(sub.currentPeriodEnd)}{sub.trialEndsAt ? ` · teste até ${formatDate(sub.trialEndsAt)}` : ""}</p>}
          <UsageBars rows={rows} />
          <p className="text-xs text-muted">Alunos são as pessoas com cargo só de aprendizagem (aluno, colaborador). Cursos arquivados e modelos não contam. O uso de IA é do mês corrente.</p>
        </Card>
        <Card className="space-y-3">
          <h2 className="text-lg font-semibold">Faturas</h2>
          {invoices.length === 0 ? <p className="text-sm text-muted">Nenhuma fatura.</p> : (
            <Table>
              <thead><tr><Th>Nº</Th><Th>Período</Th><Th>Valor</Th><Th>Situação</Th></tr></thead>
              <tbody>{invoices.map((i) => <tr key={i.id}><Td>{i.number}</Td><Td>{formatDate(i.periodStart)} a {formatDate(i.periodEnd)}<span className="block text-xs text-muted">vence {formatDate(i.dueAt)}</span></Td><Td>{formatCurrency(i.amountCents)}</Td><Td><InvoiceBadge status={i.status} overdue={i.dueAt < now} /></Td></tr>)}</tbody>
            </Table>
          )}
          <p className="text-xs text-muted">O pagamento on-line das faturas da plataforma ainda não está ativo; a administração informa a forma de pagamento.</p>
        </Card>
      </div>
      {sub && sub.status !== "CANCELLED" && plans.length > 0 && (
        <>
          <h2 className="mb-3 mt-6 text-lg font-semibold">Planos disponíveis</h2>
          {sub.requestedPlanId && <div className="mb-3"><Alert>Pedido de troca enviado para o plano {plans.find((p) => p.id === sub.requestedPlanId)?.name ?? "selecionado"}. Aguardando a administração da plataforma.</Alert></div>}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {plans.map((p) => (
              <Card key={p.id} className={`space-y-3 ${p.id === sub.planId ? "border-brand" : ""}`}>
                <div>
                  <h3 className="font-semibold">{p.name}</h3>
                  <p className="text-sm font-medium">{priceLabel(p)}</p>
                </div>
                {p.description && <p className="text-sm">{p.description}</p>}
                <PlanFeatures p={p} />
                {p.id === sub.planId ? <p className="text-sm font-semibold text-brand">Plano atual</p> : <RequestPlanButton planId={p.id} label="Pedir este plano" />}
              </Card>
            ))}
          </div>
        </>
      )}
    </>
  );
}
