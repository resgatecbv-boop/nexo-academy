"use client";
/* eslint-disable @next/next/no-img-element */

import { useActionState, useState, useTransition } from "react";
import { ActionForm, SubmitButton } from "@/components/form";
import { Alert, Button, Field, Input } from "@/components/ui";
import { ProfileFields } from "@/components/profile-fields";
import { updateMyProfileAction } from "@/app/actions/admin";
import { changePasswordAction, confirmMfaAction, disableMfaAction, startMfaAction } from "@/app/actions/auth";

export function ProfileForm({ u, marketing }: { u: Parameters<typeof ProfileFields>[0]["u"]; marketing: boolean }) {
  return (
    <ActionForm action={updateMyProfileAction}>
      {(s) => (
        <>
          <ProfileFields u={u} errors={s?.fieldErrors} />
          <label className="flex items-center gap-3 text-sm">
            <input type="checkbox" name="marketingEmail" defaultChecked={marketing} className="size-4 accent-[var(--brand)]" />
            Aceito receber novidades e ofertas por e-mail
          </label>
          <SubmitButton>Salvar perfil</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function PasswordForm() {
  return (
    <ActionForm action={changePasswordAction} resetOnSuccess>
      {(s) => (
        <>
          <Field label="Senha atual" name="current"><Input name="current" type="password" autoComplete="current-password" /></Field>
          <Field label="Nova senha" name="password" hint="Mínimo de 10 caracteres, com letras e números." error={s?.fieldErrors?.password}><Input name="password" type="password" autoComplete="new-password" /></Field>
          <Field label="Confirme a nova senha" name="confirm"><Input name="confirm" type="password" autoComplete="new-password" /></Field>
          <SubmitButton>Alterar senha</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function MfaSection({ enabled, remainingCodes }: { enabled: boolean; remainingCodes: number }) {
  const [setup, setSetup] = useState<{ qr: string; secret: string } | null>(null);
  const [pending, start] = useTransition();
  const [state, confirm] = useActionState(confirmMfaAction, undefined);

  if (state?.codes) {
    return (
      <div className="space-y-3">
        <Alert tone="success">Verificação em duas etapas ativada.</Alert>
        <p className="text-sm">Guarde estes códigos de recuperação em local seguro. Cada um pode ser usado uma vez se você perder o celular. Eles não serão exibidos novamente.</p>
        <ul className="grid grid-cols-2 gap-2 rounded-lg bg-surface-2 p-3 font-mono text-sm">{state.codes.map((c) => <li key={c}>{c}</li>)}</ul>
      </div>
    );
  }

  if (enabled) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-muted">Ativa. Restam {remainingCodes} códigos de recuperação.</p>
        <ActionForm action={disableMfaAction}>
          {() => (<><Field label="Confirme sua senha para desativar" name="password"><Input name="password" type="password" autoComplete="current-password" /></Field><SubmitButton variant="danger">Desativar</SubmitButton></>)}
        </ActionForm>
      </div>
    );
  }

  if (!setup) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-muted">Proteja sua conta com um código do aplicativo autenticador (Google Authenticator, Microsoft Authenticator, Authy ou similar) a cada login.</p>
        <Button type="button" variant="secondary" disabled={pending} onClick={() => start(async () => setSetup(await startMfaAction()))}>{pending ? "Gerando…" : "Ativar verificação em duas etapas"}</Button>
      </div>
    );
  }

  return (
    <form action={confirm} className="space-y-3">
      {state?.error && <Alert tone="error">{state.error}</Alert>}
      <p className="text-sm">1. Escaneie o QR Code com o aplicativo autenticador.</p>
      <img src={setup.qr} alt="QR Code para configurar o autenticador" className="size-44 rounded-lg bg-white p-2" />
      <p className="text-xs text-muted">Sem câmera? Digite a chave: <code className="break-all font-mono">{setup.secret}</code></p>
      <Field label="2. Digite o código de 6 dígitos" name="code"><Input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} /></Field>
      <SubmitButton pendingText="Verificando…">Confirmar e ativar</SubmitButton>
    </form>
  );
}
