"use client";

import { ActionForm, ConfirmButton } from "@/components/form";
import type { ActionState } from "@/lib/errors";

export function DeleteRole({ roleId, action }: { roleId: string; action: (s: ActionState, fd: FormData) => Promise<ActionState> }) {
  return (
    <ActionForm action={action}>
      {() => (<><input type="hidden" name="roleId" value={roleId} /><ConfirmButton message="Excluir este cargo? Esta ação não pode ser desfeita.">Excluir cargo</ConfirmButton></>)}
    </ActionForm>
  );
}
