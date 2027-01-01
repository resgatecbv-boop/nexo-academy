"use client";
/* eslint-disable @next/next/no-img-element */

import { ActionForm, SubmitButton } from "@/components/form";
import { Field, Input } from "@/components/ui";
import { removeImageAction, uploadImageAction } from "@/app/actions/sales";

/** Envio de foto para as páginas de venda (capa de curso, foto/capa do mentor, pacote, grupo). */
export function ImageUpload({ kind, id, current, label, hint, round, tall }: { kind: string; id: string; current: string | null; label: string; hint?: string; round?: boolean; tall?: boolean }) {
  const box = tall ? "aspect-[3/4] max-w-48" : "aspect-[16/9] max-w-md";
  return (
    <div className="space-y-3">
      <div className={round ? "flex items-center gap-3" : ""}>
        {current ? <img src={current} alt={label} className={round ? "size-20 rounded-full object-cover" : `${box} w-full rounded-xl object-cover`} />
          : <div className={round ? "grid size-20 place-items-center rounded-full border border-dashed border-line text-xs text-muted" : `${box} grid w-full place-items-center rounded-xl border border-dashed border-line text-sm text-muted`}>Sem foto</div>}
      </div>
      <ActionForm action={uploadImageAction} encType="multipart/form-data" resetOnSuccess>
        {() => (
          <>
            <input type="hidden" name="kind" value={kind} />
            <input type="hidden" name="id" value={id} />
            <Field label={label} name={`image-${kind}-${id}`} hint={hint ?? "Foto real em JPEG, PNG ou WebP, até 3 MB. Prefira imagens horizontais e bem iluminadas."}>
              <Input id={`image-${kind}-${id}`} name="image" type="file" accept="image/png,image/jpeg,image/webp" />
            </Field>
            <SubmitButton variant="secondary" pendingText="Enviando…">Enviar foto</SubmitButton>
          </>
        )}
      </ActionForm>
      {current && (
        <ActionForm action={removeImageAction}>
          {() => <><input type="hidden" name="kind" value={kind} /><input type="hidden" name="id" value={id} /><SubmitButton variant="ghost" pendingText="Removendo…">Remover foto</SubmitButton></>}
        </ActionForm>
      )}
    </div>
  );
}
