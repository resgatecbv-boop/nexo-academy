import Link from "next/link";
import { requireAuth } from "@/lib/auth/current";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { GRACE_DAYS, INTERVAL_LABEL, mySubscriptions } from "@/server/subscriptions";
import { Alert, Badge, ButtonLink, Card, EmptyState, PageHeader } from "@/components/ui";
import { CancelSubscription } from "@/components/subscription-forms";

export const metadata = { title: "Minhas assinaturas" };

export default async function MySubscriptionsPage() {
  const ctx = await requireAuth();
  const subs = await mySubscriptions(ctx);
  return (
    <>
      <PageHeader title="Minhas assinaturas" actions={<ButtonLink href="/assinaturas" variant="secondary">Ver planos</ButtonLink>} />
      {subs.length === 0 ? <EmptyState title="Você não tem assinaturas"><Link href="/assinaturas" className="text-brand hover:underline">Conhecer os planos</Link></EmptyState> : (
        <div className="space-y-3">
          {subs.map((s) => (
            <Card key={s.id} className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold">{s.plan.name}</h2>
                <Badge tone={s.status === "ACTIVE" ? "green" : s.status === "CANCELLED" ? "gray" : "amber"}>{s.status === "ACTIVE" ? "Ativa" : s.status === "CANCELLED" ? "Cancelada" : s.status === "PAUSED" ? "Pausada" : "Aguardando pagamento"}</Badge>
              </div>
              <p className="text-sm">{formatCurrency(s.priceCents)} {INTERVAL_LABEL[s.interval]}{s.testMode && " · ambiente de teste"}</p>
              {s.currentPeriodEnd && <p className="text-sm text-muted">{s.status === "CANCELLED" ? "Acesso até" : "Período pago até"} {formatDateTime(s.currentPeriodEnd)}{s.status !== "CANCELLED" && ` (com ${GRACE_DAYS} dias de tolerância para a próxima cobrança)`}.</p>}
              {s.status === "PENDING" && s.checkoutUrl && <Alert>Falta confirmar o pagamento. <a href={s.checkoutUrl} className="font-semibold text-brand underline">Concluir assinatura</a></Alert>}
              {(s.status === "ACTIVE" || s.status === "PAUSED") && <CancelSubscription id={s.id} />}
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
