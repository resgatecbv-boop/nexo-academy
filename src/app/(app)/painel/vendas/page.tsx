import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/rbac/context";
import { listOrders, ORDER_STATUS, salesSummary } from "@/server/commerce";
import { formatCurrency, formatDateTime, formatNumber } from "@/lib/format";
import { paymentsAvailable, getPaymentProvider } from "@/lib/payments";
import { Alert, Card, EmptyState, Input, PageHeader, Pagination, Select, Table, Td, Th } from "@/components/ui";
import { OrderStatusBadge } from "@/components/order-status";

export const metadata = { title: "Vendas" };

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return <Card className="min-w-0 border-t-2 border-t-brand"><p className="text-sm text-muted">{label}</p><p className="mt-2 text-2xl font-bold tracking-tight">{value}</p>{hint && <p className="mt-1 text-xs text-muted">{hint}</p>}</Card>;
}

export default async function SalesPage({ searchParams }: { searchParams: Promise<{ status?: string; q?: string; p?: string }> }) {
  const ctx = await requireAuth();
  if (!can(ctx, "finance.read") && !can(ctx, "sales.read_own")) redirect("/sem-permissao");
  const sp = await searchParams;
  const [s, list] = await Promise.all([salesSummary(ctx), listOrders(ctx, { status: sp.status, q: sp.q?.slice(0, 80), page: Number(sp.p) || 1 })]);
  const provider = paymentsAvailable() ? getPaymentProvider() : null;
  const qs = (p: number) => `/painel/vendas?${new URLSearchParams({ ...(sp.status ? { status: sp.status } : {}), ...(sp.q ? { q: sp.q } : {}), p: String(p) })}`;
  return (
    <>
      <PageHeader title="Central financeira · Vendas" description={list.full ? "Pedidos e pagamentos da empresa. Valores vêm dos pedidos registrados." : "Pedidos que incluem cursos sob sua responsabilidade."} />
      {list.full && (
        <div className="mb-4">
          {!provider ? <Alert tone="error">Nenhum provedor de pagamento configurado: o checkout está desativado. Veja PAYMENT_PROVIDER no arquivo .env.</Alert>
            : provider.testMode ? <Alert>Pagamentos em modo de teste ({provider.label}): nenhum valor real é cobrado.</Alert> : null}
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi label="Receita (30 dias)" value={formatCurrency(s.revenue30)} hint={`${formatNumber(s.orders30)} pedido(s) pago(s)`} />
        <Kpi label="Ticket médio (30 dias)" value={formatCurrency(s.avgTicket30)} />
        <Kpi label="Aguardando pagamento" value={formatNumber(s.pending)} />
        <Kpi label="Reembolsos (30 dias)" value={formatCurrency(s.refunded30)} hint={`${formatNumber(s.refundedCount30)} pedido(s)`} />
      </div>
      <form className="my-4 grid gap-2 sm:grid-cols-[1fr_220px_auto]" role="search">
        <Input name="q" placeholder="Nome, e-mail ou número do pedido" defaultValue={sp.q} aria-label="Buscar" />
        <Select name="status" defaultValue={sp.status ?? ""} aria-label="Situação">
          <option value="">Todas as situações</option>
          {Object.entries(ORDER_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
        <button className="min-h-11 rounded-lg border border-line px-4 text-sm font-medium hover:bg-surface-2">Filtrar</button>
      </form>
      {list.rows.length === 0 ? <EmptyState title="Nenhum pedido encontrado" /> : (
        <>
          <Table>
            <thead><tr><Th>Pedido</Th><Th>Comprador</Th><Th>Itens</Th><Th>Total</Th><Th>Situação</Th><Th>Data</Th></tr></thead>
            <tbody>
              {list.rows.map((o) => (
                <tr key={o.id}>
                  <Td><Link href={`/painel/vendas/${o.id}`} className="font-medium text-brand hover:underline">Nº {o.number}</Link>{o.testMode && o.provider !== "free" && <div className="text-xs text-muted">teste</div>}</Td>
                  <Td><div>{o.buyerName}</div>{list.full && <div className="text-xs text-muted">{o.buyerEmail}</div>}</Td>
                  <Td className="max-w-xs">{o.items.map((i) => i.title).join(", ")}</Td>
                  <Td>{formatCurrency(o.totalCents)}{o.couponCode && <div className="text-xs text-muted">cupom {o.couponCode}</div>}</Td>
                  <Td><OrderStatusBadge status={o.status} /></Td>
                  <Td>{formatDateTime(o.createdAt)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
          <Pagination page={list.page} pageSize={list.pageSize} total={list.total} href={qs} />
        </>
      )}
    </>
  );
}
