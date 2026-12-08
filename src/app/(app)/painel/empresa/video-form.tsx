"use client";

import { ActionForm, SubmitButton } from "@/components/form";
import { Field, Input } from "@/components/ui";
import { saveVideoSettingsAction } from "@/app/actions/video";

export function VideoSettingsForm({ groupId, hasSecret }: { groupId: string; hasSecret: boolean }) {
  return (
    <div className="space-y-4">
      <ActionForm action={saveVideoSettingsAction}>
        {(s) => (
          <>
            <Field label="ID do grupo de DRM" name="groupId" error={s?.fieldErrors?.groupId} hint="No Panda Vídeo: Segurança › Integrar DRM › API.">
              <Input name="groupId" defaultValue={groupId} autoComplete="off" />
            </Field>
            <Field label="Chave secreta" name="secret" error={s?.fieldErrors?.secret} hint={hasSecret ? "Já existe uma chave salva. Deixe em branco para mantê-la." : "Fica cifrada no banco e nunca é mostrada de novo."}>
              <Input name="secret" type="password" autoComplete="new-password" placeholder={hasSecret ? "••••••••" : ""} />
            </Field>
            <SubmitButton>Salvar proteção de vídeo</SubmitButton>
          </>
        )}
      </ActionForm>
      {hasSecret && (
        <ActionForm action={saveVideoSettingsAction}>
          {() => (<><input type="hidden" name="remove" value="1" /><input type="hidden" name="groupId" value="" /><SubmitButton variant="ghost" pendingText="Desligando…">Desligar a proteção</SubmitButton></>)}
        </ActionForm>
      )}
    </div>
  );
}
