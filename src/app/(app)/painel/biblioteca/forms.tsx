"use client";

import { ActionForm, ConfirmButton } from "@/components/form";
import { deleteAssetAction } from "@/app/actions/courses";

export function DeleteAsset({ id, name }: { id: string; name: string }) {
  return (
    <ActionForm action={deleteAssetAction}>
      {() => <><input type="hidden" name="assetId" value={id} /><ConfirmButton variant="secondary" message={`Excluir "${name}" definitivamente?`}>Excluir</ConfirmButton></>}
    </ActionForm>
  );
}
