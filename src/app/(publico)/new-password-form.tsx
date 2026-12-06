"use client";

import { ActionForm, SubmitButton } from "@/components/form";
import { Field, Input } from "@/components/ui";
import { resetPasswordAction } from "@/app/actions/auth";

export function NewPasswordForm({ token, cta }: { token: string; cta: string }) {
  return (
    <ActionForm action={resetPasswordAction}>
      {(s) => (
        <>
          <input type="hidden" name="token" value={token} />
          <Field label="Nova senha" name="password" hint="Mínimo de 10 caracteres, com letras e números." error={s?.fieldErrors?.password}>
            <Input name="password" type="password" autoComplete="new-password" required />
          </Field>
          <Field label="Confirme a nova senha" name="confirm" error={s?.fieldErrors?.confirm}>
            <Input name="confirm" type="password" autoComplete="new-password" required />
          </Field>
          <SubmitButton className="w-full">{cta}</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}
