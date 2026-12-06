"use client";

import { ActionForm, SubmitButton } from "@/components/form";
import { simulatePaymentAction } from "@/app/actions/commerce";

export function SimulatorButtons({ orderId }: { orderId: string }) {
  const btn = (outcome: string, label: string, variant: "primary" | "secondary" | "danger" = "primary") => (
    <ActionForm action={simulatePaymentAction} key={outcome}>
      {() => <><input type="hidden" name="orderId" value={orderId} /><input type="hidden" name="outcome" value={outcome} /><SubmitButton variant={variant} className="w-full" pendingText="Enviando notificação…">{label}</SubmitButton></>}
    </ActionForm>
  );
  return <div className="space-y-2">{btn("pix", "Simular Pix aprovado")}{btn("card", "Simular cartão aprovado", "secondary")}{btn("reject", "Simular pagamento recusado", "danger")}</div>;
}
