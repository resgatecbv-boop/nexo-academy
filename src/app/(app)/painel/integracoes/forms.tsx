"use client";

import { ActionForm, ConfirmButton, SubmitButton } from "@/components/form";
import { Field, Input, Select } from "@/components/ui";
import * as A from "@/app/actions/integrations";

const SECRET_HINT: Record<string, string> = {
  HOTMART: "Hotmart: Ferramentas › Webhook › Hottok de verificação.",
  KIWIFY: "Kiwify: Apps › Webhooks › seu webhook › Token.",
  EDUZZ: "Eduzz: Desenvolvedores › Webhook › Segurança › chave secreta usada no webhook.",
};

export function ConnectForm({ provider, connected }: { provider: string; connected: boolean }) {
  return (
    <ActionForm action={A.saveIntegrationAction}>
      {(s) => (
        <>
          <input type="hidden" name="provider" value={provider} />
          <Field label={connected ? "Trocar token / chave secreta" : "Token / chave secreta"} name="secret" error={s?.fieldErrors?.secret} hint={SECRET_HINT[provider]}>
            <Input name="secret" type="password" autoComplete="new-password" placeholder={connected ? "••••••••" : ""} />
          </Field>
          <SubmitButton>{connected ? "Salvar token" : "Conectar"}</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function ToggleForm({ provider, active }: { provider: string; active: boolean }) {
  return (
    <ActionForm action={A.toggleIntegrationAction} className="inline-block">
      {() => (<><input type="hidden" name="provider" value={provider} /><input type="hidden" name="active" value={active ? "0" : "1"} /><SubmitButton variant="secondary" pendingText="Salvando…">{active ? "Pausar" : "Retomar"}</SubmitButton></>)}
    </ActionForm>
  );
}

export function RemoveForm({ provider, label }: { provider: string; label: string }) {
  return (
    <ActionForm action={A.removeIntegrationAction} className="inline-block">
      {() => (<><input type="hidden" name="provider" value={provider} /><ConfirmButton message={`Desconectar a ${label}? Novas vendas deixam de liberar acesso (quem já comprou continua com acesso).`}>Desconectar</ConfirmButton></>)}
    </ActionForm>
  );
}

export function MapForm({ provider, courses }: { provider: string; courses: { id: string; title: string }[] }) {
  return (
    <ActionForm action={A.addProductMapAction} resetOnSuccess className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end sm:space-y-0">
      {(s) => (
        <>
          <input type="hidden" name="provider" value={provider} />
          <Field label="ID do produto na plataforma" name="externalProductId" error={s?.fieldErrors?.externalProductId}>
            <Input name="externalProductId" autoComplete="off" placeholder="1234567" />
          </Field>
          <Field label="Libera o curso" name="courseId" error={s?.fieldErrors?.courseId}>
            <Select name="courseId" defaultValue=""><option value="" disabled>Escolha…</option>{courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</Select>
          </Field>
          <SubmitButton>Vincular</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function UnmapForm({ id }: { id: string }) {
  return (
    <ActionForm action={A.removeProductMapAction} className="inline-block">
      {() => (<><input type="hidden" name="id" value={id} /><SubmitButton variant="ghost" pendingText="Removendo…">Remover</SubmitButton></>)}
    </ActionForm>
  );
}
