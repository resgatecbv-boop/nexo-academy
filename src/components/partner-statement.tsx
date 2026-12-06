import { formatCurrency, formatDate } from "@/lib/format";
import { Alert, Badge, Card, Table, Td, Th } from "@/components/ui";
import { COMMISSION_ROLE, COMMISSION_STATUS, PAYOUT_STATUS, type partnerStatement } from "@/server/marketplace/payouts";
import { PAYOUT_ACCOUNT } from "@/server/marketplace/partners";
import { ConnectAccount, RequestPayout } from "@/components/marketplace-forms";

type S = NonNullable<Awaited<ReturnType<typeof partnerStatement>>>;

export function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card className="p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-1 text-xl font-bold">{value}</p>
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </Card>
  );
}

export function BalanceAndPayouts({ s, releaseDays, approved }: { s: S; releaseDays: number; approved: boolean }) {
  const p = s.partner;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Em garantia" value={formatCurrency(s.balance.pending)} hint={`liberado após ${releaseDays} dias`} />
        <Stat label="Disponível" value={formatCurrency(s.balance.available)} />
        <Stat label="Em repasse" value={formatCurrency(s.balance.inPayout)} />
        <Stat label="Já repassado" value={formatCurrency(s.balance.paid)} />
      </div>
      <Card className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Conta de recebimento</h2>
          <Badge tone={p.payoutStatus === "ACTIVE" ? "green" : "amber"}>{PAYOUT_ACCOUNT[p.payoutStatus]}</Badge>
        </div>
        <p className="text-sm text-muted">Os valores são repassados para a sua conta no provedor de pagamentos, que faz a validação cadastral. A plataforma não guarda dados bancários nem de cartão.</p>
        {p.payoutStatus !== "ACTIVE" && (approved ? (s.payoutProvider ? <ConnectAccount /> : <Alert>Nenhum provedor de repasses está configurado ainda. A equipe financeira registra os repasses feitos diretamente no provedor.</Alert>) : <p className="text-sm text-muted">Disponível depois da aprovação do cadastro.</p>)}
        {p.payoutStatus === "ACTIVE" && <p className="text-sm">Conta {p.payoutAccountId} ({s.payoutProvider ?? p.payoutProvider}).</p>}
        {p.payoutStatus === "ACTIVE" && approved && <RequestPayout disabled={s.balance.available <= 0} />}
      </Card>
      <Card className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Extrato</h2>
          <a href="/api/marketplace/extrato" className="text-sm text-brand hover:underline">Exportar para Excel (CSV)</a>
        </div>
        {s.entries.length === 0 ? <p className="text-sm text-muted">Nenhum lançamento ainda.</p> : (
          <Table>
            <thead><tr><Th>Data</Th><Th>Pedido</Th><Th>Produto</Th><Th>Papel</Th><Th>Valor</Th><Th>Situação</Th></tr></thead>
            <tbody>
              {s.entries.map((e) => (
                <tr key={e.id}>
                  <Td>{formatDate(e.createdAt)}</Td>
                  <Td>#{e.order.number}</Td>
                  <Td className="max-w-xs text-sm">{e.orderItem?.title ?? "—"}<div className="text-xs text-muted">{(e.shareBp / 100).toLocaleString("pt-BR")}% de {formatCurrency(e.baseCents)}{e.feeCents ? ` · tarifas ${formatCurrency(e.feeCents)}` : ""}</div></Td>
                  <Td>{COMMISSION_ROLE[e.role]}{e.adjustsId && <div className="text-xs text-muted">ajuste de estorno</div>}</Td>
                  <Td className={e.amountCents < 0 ? "text-red-700" : ""}>{formatCurrency(e.amountCents)}</Td>
                  <Td><Badge tone={e.status === "AVAILABLE" ? "green" : e.status === "PAID" ? "brand" : e.status === "REVERSED" ? "red" : "amber"}>{COMMISSION_STATUS[e.status]}</Badge>{e.status === "PENDING" && <div className="text-xs text-muted">libera em {formatDate(e.availableAt)}</div>}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <Card className="space-y-2">
        <h2 className="text-lg font-semibold">Repasses</h2>
        {s.payouts.length === 0 ? <p className="text-sm text-muted">Nenhum repasse solicitado.</p> : s.payouts.map((po) => (
          <div key={po.id} className="flex flex-wrap items-center gap-2 border-b border-line py-2 text-sm last:border-0">
            <span>{formatDate(po.requestedAt)}</span>
            <span className="font-semibold">{formatCurrency(po.amountCents)}</span>
            <Badge tone={po.status === "PAID" ? "green" : po.status === "REQUESTED" || po.status === "PROCESSING" ? "amber" : "gray"}>{PAYOUT_STATUS[po.status]}</Badge>
            {po.transferRef && <span className="text-muted">ref. {po.transferRef}</span>}
            {po.failureReason && <span className="text-muted">{po.failureReason}</span>}
          </div>
        ))}
      </Card>
    </div>
  );
}
