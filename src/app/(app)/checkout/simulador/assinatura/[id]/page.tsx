import { notFound } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { providerByName } from "@/lib/payments";
import { formatCurrency } from "@/lib/format";
import { getMySubscription, INTERVAL_LABEL } from "@/server/subscriptions";
import { Alert, Card, PageHeader } from "@/components/ui";
import { SimulateCharge } from "@/components/subscription-forms";

export const metadata = { title: "Simulador de assinatura" };

/** Substitui a página do Mercado Pago no ambiente de demonstração. */
export default async function SubscriptionSimulatorPage({ params }: { params: Promise<{ id: string }> }) {
  if (!providerByName("simulador")) notFound();
  const ctx = await requireAuth();
  const { id } = await params;
  const s = await getMySubscription(ctx, id).catch(() => null);
  if (!s || s.provider !== "simulador") notFound();
  return (
    <div className="mx-auto max-w-lg">
      <PageHeader title="Simulador de assinatura" />
      <Card className="space-y-4">
        <Alert>Ambiente de demonstração: esta tela substitui a página do Mercado Pago. Nenhum valor é cobrado.</Alert>
        <p>{s.plan.name} · <strong>{formatCurrency(s.priceCents)} {INTERVAL_LABEL[s.interval]}</strong></p>
        {s.status === "CANCELLED" ? <p className="text-muted">Assinatura cancelada.</p> : <SimulateCharge id={s.id} />}
      </Card>
    </div>
  );
}
