"use client";

import { ActionForm, ConfirmButton } from "@/components/form";
import { Input } from "@/components/ui";
import { revokeCertificateAction } from "@/app/actions/assessments";

export function RevokeForm({ id }: { id: string }) {
  return (
    <details>
      <summary className="cursor-pointer text-sm text-red-700 dark:text-red-400">Revogar</summary>
      <ActionForm action={revokeCertificateAction} className="mt-2 w-60 !space-y-2">
        {() => <><input type="hidden" name="id" value={id} /><Input name="reason" placeholder="Motivo da revogação" aria-label="Motivo" required /><ConfirmButton message="Revogar este certificado? A validação pública passará a mostrar a revogação.">Confirmar revogação</ConfirmButton></>}
      </ActionForm>
    </details>
  );
}
