"use client";

import { ActionForm, SubmitButton } from "@/components/form";
import { Field, Input } from "@/components/ui";
import { logoutAction, mfaLoginAction } from "@/app/actions/auth";

export function MfaForm({ next }: { next?: string }) {
  return (
    <>
      <ActionForm action={mfaLoginAction}>
        {() => (
          <>
            <input type="hidden" name="next" value={next ?? ""} />
            <Field label="Código" name="code"><Input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={20} required autoFocus /></Field>
            <SubmitButton className="w-full" pendingText="Verificando…">Verificar</SubmitButton>
          </>
        )}
      </ActionForm>
      <form action={logoutAction} className="mt-4 text-center">
        <button className="text-sm text-muted hover:text-ink">Cancelar e sair</button>
      </form>
    </>
  );
}
