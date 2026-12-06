import Link from "next/link";
import { requireAuth } from "@/lib/auth/current";
import { AppError } from "@/lib/errors";
import { getOrderAdmin } from "@/server/commerce";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { Card, EmptyState, PageHeader, Table, Td, Th } from "@/components/ui";
import { OrderStatusBadge, METHOD_LABEL, PAYMENT_STATUS_LABEL } from "@/components/order-status";
import { RefundButton } from "./refund";

export const metadata = { title: "Pedido" };

export default async function AdminOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireAuth();
  const { id } = await params;
  let o: Awaited<ReturnType<typeof getOrderAdmin>>;
  try { o = await getOrderAdmin(ctx, id); } catch (e) { if (e instanceof AppError) return <EmptyState title="Pedido não encontrado" />; throw e; }
  return (
    <>
      <Link href="/painel/vendas" className="text-sm text-brand hover:underline">← Vendas</Link>
      <PageHeader title={`Pedido nº ${o.number}`} description={`${o.buyerName} · ${o.buyerEmail}`} actions={<OrderStatusBadge status={o.status} />} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <Table>
            <thead><tr><Th>Item</Th><Th>Preço</Th><Th>Desconto</Th><Th>Valor</Th></tr></thead>
            <tbody>
              {o.items.map((i) => <tr key={i.id}><Td>{i.title}</Td><Td>{i.quantity > 1 ? `${i.quantity} × ${formatCurrency(i.unitCents)}` : formatCurrency(i.unitCents)}</Td><Td>{i.discountCents ? formatCurrency(i.discountCents) : "—"}</Td><Td>{formatCurrency(i.unitCents * i.quantity - i.discountCents)}</Td></tr>)}
            </tbody>
          </Table>
          <Card>
            <h2 className="mb-2 font-semibold">Pagamentos</h2>
            {o.payments.length === 0 ? <p className="text-sm text-muted">Nenhuma notificação de pagamento recebida.</p> : (
              <ul className="space-y-1 text-sm">
                {o.payments.map((p) => <li key={p.id}>{METHOD_LABEL[p.method ?? ""] ?? p.method ?? "—"} · {formatCurrency(p.amountCents)} · {PAYMENT_STATUS_LABEL[p.status]} {p.statusDetail ? `(${p.statusDetail})` : ""} · {p.provider} {p.providerPaymentId} · {formatDateTime(p.updatedAt)}</li>)}
              </ul>
            )}
          </Card>
          <Card>
            <h2 className="mb-2 font-semibold">Matrículas geradas</h2>
            {o.enrollments.length === 0 ? <p className="text-sm text-muted">Nenhuma.</p> : <ul className="space-y-1 text-sm">{o.enrollments.map((e) => <li key={e.id}>{e.course.title} · {e.status === "ACTIVE" ? "ativa" : e.status === "COMPLETED" ? "concluída" : "cancelada"}</li>)}</ul>}
          </Card>
        </div>
        <Card className="h-fit space-y-3 text-sm">
          <dl className="space-y-1">
            <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd>{formatCurrency(o.subtotalCents)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Desconto</dt><dd>{o.discountCents ? `− ${formatCurrency(o.discountCents)}${o.couponCode ? ` (${o.couponCode})` : ""}` : "—"}</dd></div>
            <div className="flex justify-between text-base font-bold"><dt>Total</dt><dd>{formatCurrency(o.totalCents)}</dd></div>
            <div className="flex justify-between pt-2"><dt className="text-muted">Provedor</dt><dd>{o.provider === "free" ? "Sem cobrança" : o.provider}{o.testMode && o.provider !== "free" ? " (teste)" : ""}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Criado</dt><dd>{formatDateTime(o.createdAt)}</dd></div>
            {o.paidAt && <div className="flex justify-between"><dt className="text-muted">Pago</dt><dd>{formatDateTime(o.paidAt)}</dd></div>}
            {o.refundedAt && <div className="flex justify-between"><dt className="text-muted">Reembolsado</dt><dd>{formatDateTime(o.refundedAt)}</dd></div>}
          </dl>
          {o.canRefund && <RefundButton orderId={o.id} />}
        </Card>
      </div>
    </>
  );
}
