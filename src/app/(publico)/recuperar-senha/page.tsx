"use client";

import Link from "next/link";
import { AuthCard } from "../auth-card";
import { ActionForm, SubmitButton } from "@/components/form";
import { Field, Input } from "@/components/ui";
import { forgotPasswordAction } from "@/app/actions/auth";

export default function ForgotPage() {
  return (
    <AuthCard title="Recuperar senha" subtitle="Informe seu e-mail e enviaremos um link para criar uma nova senha.">
      <ActionForm action={forgotPasswordAction}>
        {(s) => s?.ok ? null : (
          <>
            <Field label="E-mail" name="email" error={s?.fieldErrors?.email}><Input name="email" type="email" autoComplete="email" required /></Field>
            <SubmitButton className="w-full" pendingText="Enviando…">Enviar link</SubmitButton>
          </>
        )}
      </ActionForm>
      <p className="mt-6 text-center text-sm"><Link href="/entrar" className="text-brand hover:underline">Voltar para o login</Link></p>
    </AuthCard>
  );
}
