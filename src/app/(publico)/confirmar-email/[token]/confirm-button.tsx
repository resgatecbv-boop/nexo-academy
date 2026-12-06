"use client";

import { ActionForm, SubmitButton } from "@/components/form";
import { confirmEmailAction } from "./action";

export function ConfirmEmailButton({ token }: { token: string }) {
  return (
    <ActionForm action={confirmEmailAction}>
      {() => (<><input type="hidden" name="token" value={token} /><SubmitButton className="w-full" pendingText="Confirmando…">Confirmar e-mail</SubmitButton></>)}
    </ActionForm>
  );
}
