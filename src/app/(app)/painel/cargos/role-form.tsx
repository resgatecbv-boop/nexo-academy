"use client";

import { ActionForm, SubmitButton } from "@/components/form";
import { Field, Input, Textarea } from "@/components/ui";
import type { ActionState } from "@/lib/errors";

type Group = { label: string; items: { code: string; label: string; disabled: boolean }[] };

export function RoleForm({
  action, groups, initial, roleId, readOnly, submitLabel,
}: {
  action: (s: ActionState, fd: FormData) => Promise<ActionState>;
  groups: Group[];
  initial: { name: string; description: string; permissions: string[] };
  roleId?: string;
  readOnly?: boolean;
  submitLabel: string;
}) {
  return (
    <ActionForm action={action}>
      {(s) => (
        <fieldset disabled={readOnly} className="space-y-4">
          {roleId && <input type="hidden" name="roleId" value={roleId} />}
          <Field label="Nome do cargo" name="name" error={s?.fieldErrors?.name}><Input name="name" defaultValue={initial.name} required /></Field>
          <Field label="Descrição" name="description"><Textarea name="description" rows={2} defaultValue={initial.description} /></Field>
          <div className="space-y-4">
            {groups.map((g) => (
              <div key={g.label} className="rounded-xl border border-line p-4">
                <p className="mb-3 text-sm font-semibold">{g.label}</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {g.items.map((i) => (
                    <label key={i.code} className={`flex items-start gap-3 rounded-lg p-2 text-sm hover:bg-surface-2 ${i.disabled ? "opacity-50" : ""}`}>
                      <input type="checkbox" name="permissions" value={i.code} defaultChecked={initial.permissions.includes(i.code)} disabled={i.disabled} className="mt-0.5 size-4 accent-[var(--brand)]" />
                      <span>{i.label}<span className="block font-mono text-[11px] text-muted">{i.code}</span></span>
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
          {!readOnly && <SubmitButton>{submitLabel}</SubmitButton>}
        </fieldset>
      )}
    </ActionForm>
  );
}
