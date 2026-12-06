import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/rbac/context";
import { formatCurrency, formatDate } from "@/lib/format";
import { listPlans, recentInvoices, saasOverview } from "@/server/saas/plans";
import { Badge, Card, EmptyState, PageHeader, Table, Td, Th } from "@/components/ui";
import { Stat } from "@/components/partner-statement";
import { PlanActiveButton, PlanForm } from "@/components/saas-forms";
import { InvoiceBadge, PlanFeatures, priceLabel } from "@/components/saas-ui";

export const metadata = { title: "Planos SaaS" };

export default async function PlansPage() {
  const ctx = await requireAuth();
  if (!can(ctx, "platform.companies.manage")) redirect("/sem-permissao");
  const [o, plans, invoices] = await Promise.all([saasOverview(ctx), listPlans(ctx), recentInvoices(ctx)]);
  const now = new Date();
  return (
    <>
      <PageHeader title="Planos SaaS" description="Planos comerciais da plataforma para empresas contratantes, com limites aplicados no servidor." />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Receita recorrente mensal" value={formatCurrency(o.mrrCents)} hint="assinaturas ativas ou em atraso" />
        <Stat label="Empresas" value={`${o.companies}`} hint={`${o.active} ativas · ${o.trial} em teste · ${o.internal} uso interno`} />
        <Stat label="Em atraso" value={`${o.pastDue}`} hint={`${o.cancelled} canceladas`} />
        <Stat label="Faturas em aberto" value={formatCurrency(o.openCents)} hint={`${o.openCount} fatura(s) · recebido em 30 dias: ${formatCurrency(o.paid30Cents)}`} />
      </div>
      <Card className="mb-4 space-y-3">
        <h2 className="text-lg font-semibold">Faturas em aberto</h2>
        <p className="text-sm text-muted">A cobrança recorrente automática depende do provedor de pagamentos real. Por enquanto, as faturas são geradas pela plataforma e o pagamento é registrado manualmente na página de cada empresa.</p>
        {invoices.length === 0 ? <p className="text-sm text-muted">Nenhuma fatura em aberto.</p> : (
          <Table>
            <thead><tr><Th>Nº</Th><Th>Empresa</Th><Th>Plano</Th><Th>Período</Th><Th>Valor</Th><Th>Vencimento</Th><Th>Situação</Th></tr></thead>
            <tbody>{invoices.map((i) => (
              <tr key={i.id}>
                <Td>{i.number}</Td>
                <Td><Link className="font-medium hover:underline" href={`/painel/empresas/${i.company.id}`}>{i.company.name}</Link></Td>
                <Td>{i.plan.name}</Td>
                <Td>{formatDate(i.periodStart)} a {formatDate(i.periodEnd)}</Td>
                <Td>{formatCurrency(i.amountCents)}</Td>
                <Td>{formatDate(i.dueAt)}</Td>
                <Td><InvoiceBadge status={i.status} overdue={i.dueAt < now} /></Td>
              </tr>
            ))}</tbody>
          </Table>
        )}
      </Card>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_420px]">
        <div className="space-y-3">
          {plans.length === 0 && <EmptyState title="Nenhum plano cadastrado">Crie o primeiro plano ao lado.</EmptyState>}
          {plans.map((p) => (
            <Card key={p.id} className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-lg font-semibold">{p.name} {!p.active && <Badge tone="gray">Inativo</Badge>}</h2>
                  <p className="text-sm font-medium">{priceLabel(p)}</p>
                  <p className="text-xs text-muted">{p._count.subscriptions} empresa(s) neste plano</p>
                </div>
                <PlanActiveButton id={p.id} active={p.active} />
              </div>
              {p.description && <p className="text-sm">{p.description}</p>}
              <PlanFeatures p={p} />
              <details className="rounded-xl border border-line p-3">
                <summary className="cursor-pointer text-sm font-medium">Editar plano</summary>
                <div className="mt-3"><PlanForm plan={p} /></div>
              </details>
            </Card>
          ))}
        </div>
        <Card className="h-fit space-y-3">
          <h2 className="text-lg font-semibold">Novo plano</h2>
          <PlanForm plan={null} />
        </Card>
      </div>
    </>
  );
}
