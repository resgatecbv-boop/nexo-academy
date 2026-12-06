import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/rbac/context";
import { getCompany } from "@/server/companies";
import { Alert, Card, PageHeader, StatusBadge, Table, Td, Th } from "@/components/ui";
import { formatCurrency, formatDate } from "@/lib/format";
import { db } from "@/lib/db";
import { companyBilling } from "@/server/saas/plans";
import { planLimit, type LimitKind } from "@/server/saas/limits";
import { subdomainFor } from "@/server/saas/domains";
import { AssignPlanForm, InvoiceActions, SubscriptionButtons } from "@/components/saas-forms";
import { InvoiceBadge, priceLabel, SubBadge, UsageBars } from "@/components/saas-ui";
import { CompanyEditor } from "./editor";

export const metadata = { title: "Empresa" };

export default async function CompanyPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ criada?: string }> }) {
  const ctx = await requireAuth();
  if (!can(ctx, "platform.companies.manage")) redirect("/sem-permissao");
  const { id } = await params;
  const sp = await searchParams;
  const c = await getCompany(ctx, id);
  const [b, plans, domains] = await Promise.all([
    companyBilling(ctx, id),
    db.saasPlan.findMany({ where: { active: true }, orderBy: [{ sortOrder: "asc" }, { priceCents: "asc" }], select: { id: true, name: true, trialDays: true } }),
    db.companyDomain.findMany({ where: { companyId: id }, orderBy: { createdAt: "asc" } }),
  ]);
  const sub = b.sub;
  const kinds: LimitKind[] = ["students", "courses", "storage", "ai"];
  const rows = kinds.map((kind) => ({ kind, used: kind === "students" ? b.usage.students : kind === "courses" ? b.usage.courses : kind === "storage" ? b.usage.storageBytes : b.usage.aiTokens, limit: sub ? planLimit(sub.plan, kind) : null }));
  const now = new Date();
  const sd = subdomainFor(c.slug);
  return (
    <>
      <PageHeader title={c.name} description={<span className="inline-flex items-center gap-2">Situação: <StatusBadge status={c.status} /></span>} />
      {sp.criada && <div className="mb-4"><Alert tone="success">Empresa criada. Para editar a identidade visual dela, selecione-a como empresa ativa no topo da página.</Alert></div>}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className="space-y-4">
          <Card className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">Plano e faturamento</h2>
              {sub ? <SubBadge status={sub.status} /> : <span className="text-sm text-muted">Uso interno (sem limites)</span>}
            </div>
            {sub && (
              <p className="text-sm">
                <span className="font-medium">{sub.plan.name}</span> · {priceLabel(sub.plan)} · período atual {formatDate(sub.currentPeriodStart)} a {formatDate(sub.currentPeriodEnd)}
                {sub.trialEndsAt && <> · teste até {formatDate(sub.trialEndsAt)}</>}
              </p>
            )}
            {b.requested && <Alert>A empresa pediu a troca para o plano <strong>{b.requested.name}</strong>. Confirme abaixo para aplicar.</Alert>}
            {sub?.notes && <p className="text-xs text-muted">Observações: {sub.notes}</p>}
            <UsageBars rows={rows} />
            <AssignPlanForm companyId={c.id} plans={plans} current={!!sub && sub.status !== "CANCELLED"} suggested={b.requested?.id} />
            {sub && <SubscriptionButtons companyId={c.id} active={sub.status !== "CANCELLED"} />}
          </Card>
          <Card className="space-y-3">
            <h2 className="text-lg font-semibold">Faturas</h2>
            {b.invoices.length === 0 ? <p className="text-sm text-muted">Nenhuma fatura.</p> : (
              <Table>
                <thead><tr><Th>Nº</Th><Th>Período</Th><Th>Valor</Th><Th>Vencimento</Th><Th>Situação</Th></tr></thead>
                <tbody>{b.invoices.map((i) => (
                  <tr key={i.id}>
                    <Td>{i.number}</Td>
                    <Td>{formatDate(i.periodStart)} a {formatDate(i.periodEnd)}</Td>
                    <Td>{formatCurrency(i.amountCents)}</Td>
                    <Td>{formatDate(i.dueAt)}</Td>
                    <Td><InvoiceBadge status={i.status} overdue={i.dueAt < now} />{i.paidNote && <span className="block text-xs text-muted">{i.paidNote}</span>}{i.status === "OPEN" && <div className="mt-2 min-w-60"><InvoiceActions id={i.id} companyId={c.id} /></div>}</Td>
                  </tr>
                ))}</tbody>
              </Table>
            )}
          </Card>
          <Card>
            <CompanyEditor company={c} isActive={c.id === ctx.companyId} />
          </Card>
        </div>
        <Card className="h-fit space-y-2">
          <h2 className="font-semibold">Endereços</h2>
          <p className="text-sm">Subdomínio: {sd ? <code>{sd}</code> : <span className="text-muted">defina PLATFORM_BASE_DOMAIN para ativar subdomínios</span>}</p>
          <p className="text-sm">Domínio principal: {c.customDomain ? <code>{c.customDomain}</code> : <span className="text-muted">nenhum</span>}</p>
          {domains.length > 0 && <ul className="text-sm">{domains.map((d) => <li key={d.id}>{d.domain} · {d.status === "VERIFIED" ? "verificado" : "aguardando DNS"}</li>)}</ul>}
        </Card>
      </div>
    </>
  );
}
