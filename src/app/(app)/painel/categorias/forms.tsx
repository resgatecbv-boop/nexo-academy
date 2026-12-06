"use client";

import { useState } from "react";
import { ActionForm, ConfirmButton, SubmitButton } from "@/components/form";
import { Button, Field, Input } from "@/components/ui";
import { createCategoryAction, deleteCategoryAction, renameCategoryAction } from "@/app/actions/courses";

export function NewCategory() {
  return (
    <ActionForm action={createCategoryAction} resetOnSuccess>
      {(s) => (
        <>
          <Field label="Nome" name="name" error={s?.fieldErrors?.name}><Input id="name" name="name" required maxLength={80} /></Field>
          <SubmitButton pendingText="Criando…">Criar categoria</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function CategoryRow({ id, name, courses }: { id: string; name: string; courses: number }) {
  const [editing, setEditing] = useState(false);
  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-3">
      {editing ? (
        <ActionForm action={async (p, fd) => { const r = await renameCategoryAction(p, fd); if (r?.ok) setEditing(false); return r; }} className="flex-1">
          {() => (
            <div className="flex flex-wrap gap-2">
              <input type="hidden" name="id" value={id} />
              <Input name="name" defaultValue={name} aria-label="Novo nome" className="min-w-0 flex-1" required maxLength={80} autoFocus />
              <SubmitButton>Salvar</SubmitButton>
              <Button type="button" variant="ghost" onClick={() => setEditing(false)}>Cancelar</Button>
            </div>
          )}
        </ActionForm>
      ) : (
        <>
          <div className="min-w-0 flex-1">
            <div className="font-medium">{name}</div>
            <div className="text-xs text-muted">{courses === 1 ? "1 curso" : `${courses} cursos`}</div>
          </div>
          <Button type="button" variant="ghost" onClick={() => setEditing(true)}>Renomear</Button>
          <ActionForm action={deleteCategoryAction}>
            {() => <><input type="hidden" name="id" value={id} /><ConfirmButton variant="secondary" message={`Excluir a categoria "${name}"?`}>Excluir</ConfirmButton></>}
          </ActionForm>
        </>
      )}
    </li>
  );
}
