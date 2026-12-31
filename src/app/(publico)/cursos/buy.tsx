"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { Alert, Button } from "@/components/ui";
import { addToCartAction, freeEnrollAction } from "@/app/actions/commerce";

function Submit({ children, variant = "primary", name, value }: { children: React.ReactNode; variant?: "primary" | "secondary"; name?: string; value?: string }) {
  const { pending } = useFormStatus();
  return <Button type="submit" variant={variant} disabled={pending} name={name} value={value} className="w-full">{pending ? "Aguarde…" : children}</Button>;
}

export function BuyButtons({ courseId, comboId, back, free, paymentsOn, renew = false }: { courseId?: string; comboId?: string; back: string; free: boolean; paymentsOn: boolean; renew?: boolean }) {
  const [state, action] = useActionState(free ? freeEnrollAction : addToCartAction, undefined);
  return (
    <form action={action} className="space-y-2">
      {state?.error && <Alert tone="error">{state.error}</Alert>}
      {courseId && <input type="hidden" name="courseId" value={courseId} />}
      {comboId && <input type="hidden" name="comboId" value={comboId} />}
      <input type="hidden" name="back" value={back} />
      {renew && <input type="hidden" name="renew" value="on" />}
      {free ? <Submit>{renew ? "Refazer gratuitamente" : "Inscrever-se gratuitamente"}</Submit> : paymentsOn ? (
        <>
          <Submit name="go" value="cart">{renew ? "Comprar para refazer" : "Comprar agora"}</Submit>
          <Submit variant="secondary">Adicionar ao carrinho</Submit>
        </>
      ) : <Alert>As vendas on-line ainda não foram ativadas. Fale com a escola para se matricular.</Alert>}
    </form>
  );
}
