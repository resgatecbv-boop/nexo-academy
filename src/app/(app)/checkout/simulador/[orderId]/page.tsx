import { notFound } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { getMyOrder } from "@/server/commerce";
import { providerByName } from "@/lib/payments";
import { formatCurrency } from "@/lib/format";
import { Alert, Card, PageHeader } from "@/components/ui";
import { SimulatorButtons } from "./buttons";

export const metadata = { title: "Simulador de pagamento" };

/** Página do simulador local. Só existe fora de produção e com PAYMENT_PROVIDER=simulador. */
export default async function SimulatorPage({ params }: { params: Promise<{ orderId: string }> }) {
  if (!providerByName("simulador")) notFound();
  const ctx = await requireAuth();
  const { orderId } = await params;
  const o = await getMyOrder(ctx, orderId).catch(() => null);
  if (!o || o.provider !== "simulador") notFound();
  return (
    <div className="mx-auto max-w-lg">
      <PageHeader title="Simulador de pagamento" />
      <Card className="space-y-4">
        <Alert>Ambiente de desenvolvimento: esta tela substitui a página do provedor de pagamento para testar o fluxo. Nenhum valor é cobrado e nenhum provedor é contatado.</Alert>
        <p>Pedido nº {o.number} · <strong>{formatCurrency(o.totalCents)}</strong></p>
        {o.status === "PENDING" || o.status === "FAILED" ? <SimulatorButtons orderId={o.id} /> : <p className="text-muted">Este pedido não está aguardando pagamento.</p>}
      </Card>
    </div>
  );
}
