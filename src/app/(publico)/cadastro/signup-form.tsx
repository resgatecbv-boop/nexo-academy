"use client";

import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/form";
import { Field, Input } from "@/components/ui";
import { signupAction } from "@/app/actions/auth";

export function SignupForm() {
  return (
    <ActionForm action={signupAction} resetOnSuccess>
      {(s) => s?.ok ? null : (
        <>
          <Field label="Nome completo" name="name" error={s?.fieldErrors?.name}><Input name="name" autoComplete="name" required /></Field>
          <Field label="E-mail" name="email" error={s?.fieldErrors?.email}><Input name="email" type="email" autoComplete="email" required /></Field>
          <Field label="Senha" name="password" hint="Mínimo de 10 caracteres, com letras e números." error={s?.fieldErrors?.password}>
            <Input name="password" type="password" autoComplete="new-password" required />
          </Field>
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" name="acceptTerms" className="mt-1 size-4 accent-[var(--brand)]" required />
            <span>Li e aceito os <Link href="/termos" target="_blank" className="text-brand underline">termos de uso</Link> e a <Link href="/privacidade" target="_blank" className="text-brand underline">política de privacidade</Link>.</span>
          </label>
          <label className="flex items-start gap-3 text-sm text-muted">
            <input type="checkbox" name="marketingEmail" className="mt-1 size-4 accent-[var(--brand)]" />
            <span>Quero receber novidades e ofertas por e-mail (opcional, pode ser cancelado a qualquer momento).</span>
          </label>
          <SubmitButton className="w-full" pendingText="Criando conta…">Criar conta</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}
