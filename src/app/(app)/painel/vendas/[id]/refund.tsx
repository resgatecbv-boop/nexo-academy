"use client";

import { ActionForm, ConfirmButton } from "@/components/form";
import { refundOrderAction } from "@/app/actions/commerce";

export function RefundButton({ orderId }: { orderId: string }) {
  return (
    <ActionForm action={refundOrderAction}>
      {() => <><input type="hidden" name="orderId" value={orderId} /><ConfirmButton message="Reembolsar este pedido? O valor é estornado pelo provedor e o acesso aos cursos do pedido é encerrado.">Reembolsar pedido</ConfirmButton></>}
    </ActionForm>
  );
}
