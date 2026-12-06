"use client";

import { ActionForm, SubmitButton } from "@/components/form";
import { Field, Input, Select, Textarea } from "@/components/ui";
import { saveComboAction } from "@/app/actions/commerce";

type C = { id: string; title: string; status: string; price: string };

export function ComboForm({ combo, courses }: { combo?: { id: string; title: string; description: string | null; price: string; status: string; courseIds: string[] }; courses: C[] }) {
  return (
    <ActionForm action={saveComboAction}>
      {(s) => (
        <>
          {combo && <input type="hidden" name="id" value={combo.id} />}
          <Field label="Nome do combo" name="title" error={s?.fieldErrors?.title}><Input id="title" name="title" defaultValue={combo?.title} required /></Field>
          <Field label="Descrição" name="description"><Textarea id="description" name="description" rows={4} defaultValue={combo?.description ?? ""} /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Preço do combo (R$)" name="price" error={s?.fieldErrors?.price}><Input id="price" name="price" inputMode="decimal" defaultValue={combo?.price} required /></Field>
            <Field label="Situação" name="status"><Select id="status" name="status" defaultValue={combo?.status ?? "DRAFT"}><option value="DRAFT">Rascunho</option><option value="ACTIVE">À venda</option><option value="ARCHIVED">Arquivado</option></Select></Field>
          </div>
          <fieldset>
            <legend className="mb-2 text-sm font-medium">Cursos incluídos (mínimo 2)</legend>
            <div className="max-h-80 space-y-1 overflow-auto rounded-lg border border-line p-2">
              {courses.map((c) => (
                <label key={c.id} className="flex items-center gap-3 rounded px-2 py-1.5 text-sm hover:bg-surface-2">
                  <input type="checkbox" name="courses" value={c.id} defaultChecked={combo?.courseIds.includes(c.id)} className="size-4 accent-[var(--brand)]" />
                  <span className="flex-1">{c.title}</span>
                  <span className="text-xs text-muted">{c.status === "PUBLISHED" ? c.price : "rascunho"}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <SubmitButton>Salvar combo</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}
