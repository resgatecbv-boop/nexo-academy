"use client";

import { useEffect, useState } from "react";

type BIP = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

/** Registra o service worker (somente em produção, para não interferir no desenvolvimento). */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
  }, []);
  return null;
}

const DISMISS_KEY = "nexo-install-dismissed";

/**
 * Convite para instalar o aplicativo (PWA). No Android/Chrome usa o aviso nativo do navegador;
 * no iPhone/iPad explica o caminho pelo menu Compartilhar (o Safari não tem aviso automático).
 */
export function InstallPrompt({ name }: { name: string }) {
  const [evt, setEvt] = useState<BIP | null>(null);
  const [ios, setIos] = useState(false);
  const [hidden, setHidden] = useState(true);

  useEffect(() => {
    const standalone = matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone;
    if (standalone || localStorage.getItem(DISMISS_KEY)) return;
    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent) && !/crios|fxios/i.test(navigator.userAgent);
    if (isIos) { setIos(true); setHidden(false); }
    const onPrompt = (e: Event) => { e.preventDefault(); setEvt(e as BIP); setHidden(false); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  if (hidden || (!evt && !ios)) return null;
  const dismiss = () => { localStorage.setItem(DISMISS_KEY, "1"); setHidden(true); };
  return (
    <div role="region" aria-label="Instalar aplicativo" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-4 text-sm">
      <p className="min-w-0 flex-1">
        <span className="font-semibold">Instale o aplicativo {name}</span>{" "}
        {ios ? <>no iPhone: toque em <span aria-label="Compartilhar">Compartilhar</span> e depois em <b>Adicionar à Tela de Início</b>.</> : "para abrir direto da tela inicial, em tela cheia."}
      </p>
      <div className="flex gap-2">
        {evt && <button type="button" className="rounded-lg bg-brand px-3 py-2 font-semibold text-brand-fg" onClick={async () => { await evt.prompt(); const c = await evt.userChoice; if (c.outcome === "accepted") setHidden(true); setEvt(null); }}>Instalar</button>}
        <button type="button" className="rounded-lg border border-line px-3 py-2" onClick={dismiss}>Agora não</button>
      </div>
    </div>
  );
}
