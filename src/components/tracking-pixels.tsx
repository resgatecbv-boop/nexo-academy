"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";

/**
 * Pixel do Facebook (Meta) e tag do Google (GA4 / Google Ads) da empresa.
 * Pela LGPD, nada é carregado antes de o visitante aceitar os cookies de marketing.
 * Os IDs já chegam validados do servidor (só números ou G-/AW-…), então não há como injetar código.
 */
export type PixelIds = { metaPixelId: string | null; googleTagId: string | null; googleAdsConversion: string | null };
export type PurchaseEvent = { orderId: string; valueCents: number; currency: string };

const CONSENT_KEY = "nexo-cookies-marketing";

type Fbq = ((...args: unknown[]) => void) & { callMethod?: (...a: unknown[]) => void; queue: unknown[]; loaded: boolean; version: string; push: unknown };
type W = Window & { fbq?: Fbq; _fbq?: Fbq; dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void; __nexoPixels?: Set<string> };

function addScript(src: string) {
  const s = document.createElement("script");
  s.async = true;
  s.src = src;
  document.head.appendChild(s);
}

/** Carrega cada pixel uma única vez por página. Devolve true se foi carregado agora. */
function load(ids: PixelIds) {
  const w = window as W;
  w.__nexoPixels ??= new Set();
  if (ids.metaPixelId && !w.__nexoPixels.has("meta:" + ids.metaPixelId)) {
    if (!w.fbq) {
      const f = function (...args: unknown[]) { if (f.callMethod) f.callMethod(...args); else f.queue.push(args); } as Fbq;
      f.push = f; f.loaded = true; f.version = "2.0"; f.queue = [];
      w.fbq = f; w._fbq = f;
      addScript("https://connect.facebook.net/en_US/fbevents.js");
    }
    w.fbq("init", ids.metaPixelId);
    w.fbq("track", "PageView");
    w.__nexoPixels.add("meta:" + ids.metaPixelId);
  }
  // A conversão do Google Ads precisa da tag AW- configurada, mesmo que o campo principal seja um G-.
  const googleIds = [ids.googleTagId, ids.googleAdsConversion?.split("/")[0]].filter((v, i, a): v is string => !!v && a.indexOf(v) === i);
  for (const gid of googleIds) {
    if (w.__nexoPixels.has("google:" + gid)) continue;
    if (!w.gtag) {
      w.dataLayer ??= [];
      // gtag precisa empurrar o objeto "arguments", não um array.
      // eslint-disable-next-line prefer-rest-params
      w.gtag = function () { w.dataLayer!.push(arguments); };
      w.gtag("js", new Date());
      addScript("https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(gid));
    }
    w.gtag("config", gid);
    w.__nexoPixels.add("google:" + gid);
  }
}

function trackPurchase(ids: PixelIds, p: PurchaseEvent) {
  const key = "nexo-compra-" + p.orderId;
  if (localStorage.getItem(key)) return; // conta a compra uma vez só, mesmo recarregando o pedido
  localStorage.setItem(key, "1");
  const w = window as W;
  const value = Math.round(p.valueCents) / 100;
  // Envia só para os IDs desta empresa (trackSingle / send_to), mesmo que outro pixel já esteja na página.
  if (ids.metaPixelId) w.fbq?.("trackSingle", ids.metaPixelId, "Purchase", { value, currency: p.currency }, { eventID: p.orderId });
  if (ids.googleTagId) w.gtag?.("event", "purchase", { send_to: ids.googleTagId, transaction_id: p.orderId, value, currency: p.currency });
  if (ids.googleAdsConversion) w.gtag?.("event", "conversion", { send_to: ids.googleAdsConversion, transaction_id: p.orderId, value, currency: p.currency });
}

export function TrackingPixels({ ids, purchase }: { ids: PixelIds; purchase?: PurchaseEvent }) {
  const enabled = !!(ids.metaPixelId || ids.googleTagId || ids.googleAdsConversion);
  const [consent, setConsent] = useState<"yes" | "no" | null | undefined>(undefined);
  const pathname = usePathname();
  const lastPath = useRef<string | null>(null);

  useEffect(() => {
    const v = localStorage.getItem(CONSENT_KEY);
    setConsent(v === "yes" || v === "no" ? v : null);
  }, []);

  useEffect(() => {
    if (!enabled || consent !== "yes") return;
    load(ids);
    if (purchase) trackPurchase(ids, purchase);
  }, [enabled, consent, ids, purchase]);

  // Navegação dentro do site (sem recarregar): avisa a Meta da nova página. O Google já mede sozinho.
  useEffect(() => {
    if (!enabled || consent !== "yes") return;
    if (lastPath.current && lastPath.current !== pathname) (window as W).fbq?.("track", "PageView");
    lastPath.current = pathname;
  }, [enabled, consent, pathname]);

  if (!enabled || consent !== null) return null;
  const answer = (v: "yes" | "no") => { localStorage.setItem(CONSENT_KEY, v); setConsent(v); };
  return (
    <div role="dialog" aria-label="Aviso de cookies" className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-xl rounded-2xl border border-line bg-surface p-4 text-sm shadow-xl sm:inset-x-auto sm:right-4">
      <p>
        Usamos cookies de marketing (Facebook e Google) para medir nossos anúncios.{" "}
        <Link href="/privacidade" className="text-brand underline">Política de privacidade</Link>
      </p>
      <div className="mt-3 flex justify-end gap-2">
        <button type="button" onClick={() => answer("no")} className="min-h-11 rounded-lg px-4 font-medium hover:bg-surface-2">Recusar</button>
        <button type="button" onClick={() => answer("yes")} className="min-h-11 rounded-lg bg-brand px-4 font-semibold text-brand-fg hover:bg-brand-strong">Aceitar</button>
      </div>
    </div>
  );
}
