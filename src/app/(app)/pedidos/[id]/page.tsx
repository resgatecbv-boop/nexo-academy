import Link from "next/link";
import { requireAuth } from "@/lib/auth/current";
import { AppError } from "@/lib/errors";
import { getMyOrder } from "@/server/commerce";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { Alert, ButtonLink, Card, EmptyState, PageHeader } from "@/components/ui";
import { OrderStatusBadge, METHOD_LABEL } from "@/components/order-status";
import { AutoRefresh, CancelOrder } from "./client";
import { TrackingPixels } from "@/components/tracking-pixels";
import { trackingFor } from "@/server/tracking";

export const metadata = { title: "Pedido" };

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireAuth();
  const { id } = await params;
  let o: Awaited<ReturnType<typeof getMyOrder>>;
  try { o = await getMyOrder(ctx, id); } catch (e) { if (e instanceof AppError) return <EmptyState title="Pedido não encontrado"><Link href="/pedidos" className="text-brand hover:underline">Meus pedidos</Link></EmptyState>; throw e; }
  const courseIds = [...new Set(o.items.flatMap((i) => i.courseIds))];
  const hasMentorship = o.items.some((i) => i.mentorshipPackageId || i.mentorshipGroupId);
  const released = o.clientOrgId ? "As licenças já estão no saldo da empresa."
    : courseIds.length === 0 && hasMentorship ? (o.items.some((i) => i.mentorshipPackageId) ? "Suas sessões de mentoria já estão disponíveis para agendar." : "Sua vaga na turma está garantida.")
    : `${courseIds.length === 1 ? "O curso já está liberado." : "Os cursos já estão liberados."}${hasMentorship ? " As mentorias também já estão disponíveis." : ""}`;
  // A compra só é contada nos anúncios quando o pagamento real está confirmado (nunca em teste), uma vez por pedido.
  const pixels = o.status === "PAID" && o.totalCents > 0 && !o.testMode ? await trackingFor(o.companyId) : null;
  return (
    <>
      {pixels && <TrackingPixels ids={pixels} purchase={{ orderId: o.id, valueCents: o.totalCents, currency: "BRL" }} />}
      <PageHeader title={`Pedido nº ${o.number}`} description={`Criado em ${formatDateTime(o.createdAt)}`} actions={<OrderStatusBadge status={o.status} />} />
      {o.testMode && o.provider !== "free" && <div className="mb-4"><Alert>Pedido em ambiente de teste: nenhum valor real é cobrado.</Alert></div>}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_340px]">
        <Card className="space-y-4">
          {o.status === "PAID" && (
            <Alert tone="success">Pagamento confirmado em {formatDateTime(o.paidAt)}. {released}</Alert>
          )}
          {o.status === "PENDING" && (
            <>
              <Alert>Aguardando a confirmação do pagamento. Pagamentos por Pix costumam ser confirmados em poucos segundos; esta página se atualiza sozinha.</Alert>
              <AutoRefresh />
            </>
          )}
          {o.status === "FAILED" && <Alert tone="error">O pagamento não foi aprovado. Você pode tentar novamente com outro meio de pagamento.</Alert>}
          {o.status === "EXPIRED" && <Alert>Este pedido expirou sem pagamento. Monte um novo pedido pelo carrinho.</Alert>}
          {o.status === "REFUNDED" && <Alert>Este pedido foi reembolsado em {formatDateTime(o.refundedAt)} e {o.clientOrgId ? "as licenças foram revogadas" : "o acesso aos cursos foi encerrado"}.</Alert>}
          <ul className="divide-y divide-line">
            {o.items.map((i) => (
              <li key={i.id} className="flex justify-between gap-3 py-2 text-sm">
                <span>{i.title}{i.quantity > 1 && <span className="block text-xs text-muted">{i.quantity} × {formatCurrency(i.unitCents)}</span>}</span>
                <span>{i.discountCents ? <s className="mr-1 text-muted">{formatCurrency(i.unitCents * i.quantity)}</s> : null}{formatCurrency(i.unitCents * i.quantity - i.discountCents)}</span>
              </li>
            ))}
          </ul>
          <dl className="space-y-1 border-t border-line pt-3 text-sm">
            <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd>{formatCurrency(o.subtotalCents)}</dd></div>
            {o.discountCents > 0 && <div className="flex justify-between"><dt className="text-muted">Desconto{o.couponCode ? ` (${o.couponCode})` : ""}</dt><dd>− {formatCurrency(o.discountCents)}</dd></div>}
            <div className="flex justify-between text-base font-bold"><dt>Total</dt><dd>{formatCurrency(o.totalCents)}</dd></div>
          </dl>
        </Card>
        <Card className="h-fit space-y-3">
          {(o.status === "PENDING" || o.status === "FAILED") && o.checkoutUrl && <ButtonLink href={o.checkoutUrl} className="w-full">{o.status === "FAILED" ? "Tentar pagar novamente" : "Ir para o pagamento"}</ButtonLink>}
          {o.status === "PAID" && !o.clientOrgId && courseIds.length === 0 && hasMentorship
            ? <ButtonLink href="/mentorias/minhas" className="w-full">{o.items.some((i) => i.mentorshipPackageId) ? "Agendar minha sessão" : "Ver minhas mentorias"}</ButtonLink>
            : o.status === "PAID" && <ButtonLink href={courseIds.length === 1 ? `/aprender/${courseIds[0]}` : "/aprender"} className="w-full">Começar a estudar</ButtonLink>}
          {(o.status === "PENDING" || o.status === "FAILED") && <CancelOrder orderId={o.id} />}
          {o.payments.length > 0 && (
            <div className="text-sm">
              <h2 className="mb-1 font-semibold">Pagamentos</h2>
              <ul className="space-y-1 text-muted">
                {o.payments.map((p) => <li key={p.id}>{METHOD_LABEL[p.method ?? ""] ?? p.method ?? "—"} · {formatCurrency(p.amountCents)} · {p.status === "APPROVED" ? "aprovado" : p.status === "REJECTED" ? "recusado" : p.status === "REFUNDED" ? "estornado" : "pendente"}</li>)}
              </ul>
            </div>
          )}
          <Link href="/pedidos" className="block text-sm text-brand hover:underline">Todos os meus pedidos</Link>
        </Card>
      </div>
    </>
  );
}
