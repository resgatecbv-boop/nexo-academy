"use client";

import { ActionForm, SubmitButton } from "@/components/form";
import { Field, Input } from "@/components/ui";
import { createCompanyAction } from "@/app/actions/admin";
import { CompanyFields } from "../company-fields";

export function NewCompanyForm() {
  return (
    <ActionForm action={createCompanyAction}>
      {(s) => (
        <>
          <CompanyFields errors={s?.fieldErrors} platform />
          <div className="rounded-xl border border-line p-4">
            <p className="mb-3 text-sm font-semibold">Administrador da empresa (opcional)</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nome" name="adminName" error={s?.fieldErrors?.adminName}><Input name="adminName" /></Field>
              <Field label="E-mail" name="adminEmail" error={s?.fieldErrors?.adminEmail} hint="Recebe convite para criar a senha."><Input name="adminEmail" type="email" /></Field>
            </div>
          </div>
          <SubmitButton pendingText="Criando…">Criar empresa</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}
