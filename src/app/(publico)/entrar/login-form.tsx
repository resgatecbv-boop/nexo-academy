"use client";

import { useActionState, useState } from "react";
import { ActionForm, SubmitButton } from "@/components/form";
import { Alert, Field, Input } from "@/components/ui";
import { loginAction, resendVerificationAction } from "@/app/actions/auth";

export function LoginForm({ next }: { next?: string }) {
  const [email, setEmail] = useState("");
  const [state, action] = useActionState(loginAction, undefined);
  return (
    <>
      <form action={action} className="space-y-4" noValidate>
        {state?.error && <Alert tone="error">{state.error}</Alert>}
        <input type="hidden" name="next" value={next ?? ""} />
        <Field label="E-mail" name="email"><Input name="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="Senha" name="password"><Input name="password" type="password" autoComplete="current-password" required /></Field>
        <SubmitButton className="w-full" pendingText="Entrando…">Entrar</SubmitButton>
      </form>
      {state?.fieldErrors?.unverified && (
        <ActionForm action={resendVerificationAction} className="mt-3">
          {() => (
            <>
              <input type="hidden" name="email" value={email} />
              <SubmitButton variant="secondary" className="w-full" pendingText="Enviando…">Reenviar link de confirmação</SubmitButton>
            </>
          )}
        </ActionForm>
      )}
      <p className="mt-4 text-center text-xs text-muted">Login com Google e Apple será disponibilizado em uma próxima etapa.</p>
    </>
  );
}
