import { requirePermission } from "@/lib/auth/current";
import { can } from "@/lib/rbac/context";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { getPayoutProvider } from "@/lib/payouts";
import { ledgerSummary, listPayouts, PAYOUT_STATUS } from "@/server/marketplace/payouts";
import { Alert, Badge, EmptyState, PageHeader, Table, Td, Th } from "@/components/ui";
import { ProcessPayout } from "@/components/marketplace-forms";
import { Stat } from "@/components/partner-statement";

export const metadata = { title: "Repasses" };

export default async function PayoutsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const ctx = await requirePermission("finance.read");
  const status = (await searchParams).status;
  const [sum, rows] = await Promise.all([ledgerSummary(ctx), listPayouts(ctx, status)]);
  const prov = getPayoutProvider();
  const manage = can(ctx, "finance.manage");
  return (
    <>
      <PageHeader title="Repasses aos parceiros" description="Divisão das vendas do marketplace e transferências para vendedores, coprodutores e afiliados." />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat label="Parte da plataforma" value={formatCurrency(sum.platform)} />
        <Stat label="Parceiros: em garantia" value={formatCurrency(sum.partnersPending)} />
        <Stat label="Parceiros: disponível" value={formatCurrency(sum.partnersAvailable)} />
        <Stat label="Parceiros: repassado" value={formatCurrency(sum.partnersPaid)} />
        <Stat label="Estornado" value={formatCurrency(sum.reversed)} />
        <Stat label="Tarifas do provedor" value={formatCurrency(sum.fees)} hint="informadas nos pagamentos" />
      </div>
      <div className="mb-4">
        {prov ? <Alert>Provedor de repasses: {prov.label}{prov.testMode ? ". Modo de teste: nenhum valor real é transferido." : ""}</Alert>
          : <Alert>Nenhum provedor de repasses configurado. Faça a transferência no painel do provedor de pagamentos e registre aqui o identificador.</Alert>}
      </div>
      <nav className="mb-3 flex flex-wrap gap-2 text-sm" aria-label="Filtrar">
        {[["", "Todos"], ...Object.entries(PAYOUT_STATUS)].map(([k, v]) => <a key={k} href={k ? `?status=${k}` : "?"} className={`rounded-full border px-3 py-1 ${(status ?? "") === k ? "border-brand text-brand" : "border-line text-muted"}`}>{v}</a>)}
      </nav>
      {rows.length === 0 ? <EmptyState title="Nenhum repasse" /> : (
        <Table>
          <thead><tr><Th>Solicitado em</Th><Th>Parceiro</Th><Th>Valor</Th><Th>Situação</Th><Th>Ação</Th></tr></thead>
          <tbody>
            {rows.map((po) => (
              <tr key={po.id}>
                <Td>{formatDateTime(po.requestedAt)}</Td>
                <Td><span className="font-medium">{po.partner.tradeName}</span><div className="text-xs text-muted">{po.partner.user.name}</div></Td>
                <Td className="font-semibold">{formatCurrency(po.amountCents)}</Td>
                <Td><Badge tone={po.status === "PAID" ? "green" : po.status === "REQUESTED" ? "amber" : "gray"}>{PAYOUT_STATUS[po.status]}</Badge>{po.transferRef && <div className="text-xs text-muted">{po.method === "manual" ? "registrado" : po.provider}: {po.transferRef}</div>}{po.failureReason && <div className="text-xs text-muted">{po.failureReason}</div>}</Td>
                <Td>{manage && po.status === "REQUESTED" ? <ProcessPayout id={po.id} providerLabel={prov?.label ?? null} canProvider={!!prov && po.partner.payoutProvider === prov.name && !!po.partner.payoutAccountId} /> : null}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </>
  );
}
