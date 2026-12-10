"use client";

import { useEffect, useState } from "react";
import { ActionForm, SubmitButton } from "@/components/form";
import { Alert, Button, Field, Input, Select, Textarea } from "@/components/ui";
import * as A from "@/app/actions/notifications";

function keyBytes(base64url: string) {
  const pad = "=".repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function registration() {
  return (await navigator.serviceWorker.getRegistration("/")) ?? navigator.serviceWorker.register("/sw.js", { scope: "/" });
}

type State = "loading" | "unsupported" | "ios-install" | "denied" | "off" | "on";

/** Liga ou desliga as notificações no aparelho atual (celular ou computador). */
export function PushToggle({ publicKey }: { publicKey: string | null }) {
  const [state, setState] = useState<State>("loading");
  const [msg, setMsg] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
      const standalone = matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone;
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        setState(ios && !standalone ? "ios-install" : "unsupported");
        return;
      }
      if (Notification.permission === "denied") { setState("denied"); return; }
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      // A inscrição do navegador pode ser de outra pessoa ou empresa: só mostra "ativado" se o servidor confirmar.
      setState(sub && (await A.deviceStatusAction(sub.endpoint)) ? "on" : "off");
    })().catch(() => setState("unsupported"));
  }, []);

  if (!publicKey) return null;

  async function enable() {
    setBusy(true); setMsg(null);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { setState(perm === "denied" ? "denied" : "off"); return; }
      const reg = await registration();
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey!) }));
      const r = await A.registerDeviceAction(sub.toJSON());
      if (r?.error) { setMsg({ tone: "error", text: r.error }); return; }
      setState("on"); setMsg({ tone: "success", text: "Pronto! Você vai receber os avisos neste aparelho." });
    } catch {
      setMsg({ tone: "error", text: "Não foi possível ativar os avisos neste navegador." });
    } finally { setBusy(false); }
  }

  async function disable() {
    setBusy(true); setMsg(null);
    try {
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) { await A.removeDeviceAction(sub.endpoint); await sub.unsubscribe(); }
      setState("off"); setMsg({ tone: "success", text: "Avisos desativados neste aparelho." });
    } finally { setBusy(false); }
  }

  return (
    <div className="space-y-3 rounded-2xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-semibold">Notificações no celular</p>
          <p className="text-sm text-muted">
            {state === "on" ? "Ativadas neste aparelho." :
              state === "denied" ? "O navegador está bloqueando as notificações deste site. Libere nas configurações do navegador e volte aqui." :
              state === "ios-install" ? "No iPhone, primeiro instale o aplicativo: toque em Compartilhar e em Adicionar à Tela de Início. Depois abra pelo ícone e ative aqui." :
              state === "unsupported" ? "Este navegador não recebe notificações." :
              "Receba aviso de compra aprovada, curso liberado, certificado e comunicados da escola."}
          </p>
        </div>
        {state === "off" && <Button type="button" onClick={enable} disabled={busy}>{busy ? "Ativando…" : "Ativar notificações"}</Button>}
        {state === "on" && <Button type="button" variant="secondary" onClick={disable} disabled={busy}>{busy ? "Desativando…" : "Desativar"}</Button>}
      </div>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
    </div>
  );
}

export function MarkAllRead() {
  return (
    <ActionForm action={A.markAllReadAction} className="inline-block">
      {() => <SubmitButton variant="secondary" pendingText="Marcando…">Marcar todos como lidos</SubmitButton>}
    </ActionForm>
  );
}

export function BroadcastForm({ courses }: { courses: { id: string; title: string }[] }) {
  return (
    <ActionForm action={A.sendBroadcastAction} resetOnSuccess>
      {(s) => (
        <>
          <Field label="Para quem" name="courseId">
            <Select name="courseId" defaultValue="">
              <option value="">Todas as pessoas da escola</option>
              {courses.map((c) => <option key={c.id} value={c.id}>Alunos de: {c.title}</option>)}
            </Select>
          </Field>
          <Field label="Título" name="title" error={s?.fieldErrors?.title}><Input name="title" maxLength={80} placeholder="Aula ao vivo hoje às 20h" /></Field>
          <Field label="Mensagem" name="body" error={s?.fieldErrors?.body}><Textarea name="body" rows={3} maxLength={300} placeholder="Entre pelo aplicativo e garanta seu lugar." /></Field>
          <Field label="Abrir qual página ao tocar (opcional)" name="url" hint="Uma página da plataforma, por exemplo /aprender ou /comunidade." error={s?.fieldErrors?.url}><Input name="url" placeholder="/aprender" /></Field>
          <SubmitButton pendingText="Enviando…">Enviar aviso</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}
