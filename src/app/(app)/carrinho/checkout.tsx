"use client";

import { ActionForm, SubmitButton } from "@/components/form";
import { checkoutAction } from "@/app/actions/commerce";

export function CheckoutForm({ coupon, free }: { coupon: string; free: boolean }) {
  return (
    <ActionForm action={checkoutAction}>
      {() => (
        <>
          <input type="hidden" name="coupon" value={coupon} />
          <SubmitButton className="w-full" pendingText="Gerando pagamento…">{free ? "Confirmar inscrição" : "Ir para o pagamento"}</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}
