"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { ActionForm, ConfirmButton } from "@/components/form";
import { cancelMyOrderAction } from "@/app/actions/commerce";

/** Atualiza a página a cada 5 s enquanto o pagamento está pendente (até 10 min). */
export function AutoRefresh() {
  const router = useRouter();
  useEffect(() => {
    const start = Date.now();
    const t = setInterval(() => {
      if (Date.now() - start > 10 * 60_000) return clearInterval(t);
      if (document.visibilityState === "visible") router.refresh();
    }, 5000);
    return () => clearInterval(t);
  }, [router]);
  return null;
}

export function CancelOrder({ orderId }: { orderId: string }) {
  return (
    <ActionForm action={cancelMyOrderAction}>
      {() => <><input type="hidden" name="orderId" value={orderId} /><ConfirmButton variant="secondary" message="Cancelar este pedido? Se você já pagou, aguarde a confirmação em vez de cancelar.">Cancelar pedido</ConfirmButton></>}
    </ActionForm>
  );
}
