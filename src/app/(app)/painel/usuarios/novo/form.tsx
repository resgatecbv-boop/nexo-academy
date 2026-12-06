"use client";

import { ActionForm, SubmitButton } from "@/components/form";
import { Field, Input, Select } from "@/components/ui";
import { createUserAction } from "@/app/actions/admin";

export function NewUserForm({ roles }: { roles: { id: string; name: string }[] }) {
  return (
    <ActionForm action={createUserAction}>
      {(s) => (
        <>
          <Field label="Nome completo" name="name" error={s?.fieldErrors?.name}><Input name="name" required /></Field>
          <Field label="E-mail" name="email" error={s?.fieldErrors?.email}><Input name="email" type="email" required /></Field>
          <Field label="Cargo" name="roleId" error={s?.fieldErrors?.roleId} hint="Só aparecem cargos com permissões que você também possui.">
            <Select name="roleId" defaultValue={roles.find((r) => r.name === "Aluno")?.id}>
              {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </Select>
          </Field>
          <SubmitButton pendingText="Enviando convite…">Cadastrar e enviar convite</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}
