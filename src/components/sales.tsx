/* eslint-disable @next/next/no-img-element */
import { PRICE_UNDEFINED } from "@/lib/price";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { readableOn, shade } from "@/lib/color";
import { formatCurrency } from "@/lib/format";
import type { SalesConfig } from "@/server/branding";
import { cx } from "@/components/ui";
import { Countdown } from "@/components/countdown";

/**
 * Visual das páginas de venda (vitrine, curso, mentor): fundo escuro, fotos reais,
 * cor de destaque viva, contador regressivo e botão "Tirar dúvidas" pelo WhatsApp.
 * As cores vêm de Identidade visual › Páginas de venda.
 */

const safe = (c: string, d: string) => (/^#[0-9a-fA-F]{6}$/.test(c) ? c : d);

/** Variáveis de cor do tema de vendas. Os componentes comuns (botões, campos, cartões) herdam o visual. */
export function salesVars(cfg: Pick<SalesConfig, "highlight" | "background">): CSSProperties {
  const accent = safe(cfg.highlight, "#B8F34B");
  const bg = safe(cfg.background, "#0B0F0C");
  return {
    "--brand": accent, "--brand-strong": shade(accent, 0.25), "--brand-fg": readableOn(accent), "--brand-soft": shade(accent, -0.8),
    "--bg": bg, "--surface": shade(bg, 0.06), "--surface-2": shade(bg, 0.12), "--border": shade(bg, 0.18),
    "--text": "#F4F7F1", "--muted": "#A7B1A3", "--sale-accent": accent, "--sale-bg": bg,
    colorScheme: "dark",
  } as CSSProperties;
}

/** Fundo escuro de vendas. `bleed` ocupa a largura toda no celular dentro do painel. */
export function SalesTheme({ cfg, children, bleed, className }: { cfg: SalesConfig; children: ReactNode; bleed?: boolean; className?: string }) {
  return (
    <div style={salesVars(cfg)} className={cx("sales bg-bg text-ink", bleed && "-mx-4 -mt-6 -mb-24 pb-24 lg:mx-0 lg:mt-0 lg:mb-0 lg:overflow-hidden lg:rounded-3xl lg:pb-6", className)}>
      {children}
    </div>
  );
}

/** Link do WhatsApp com a mensagem inicial; {item} vira o nome do curso ou da mentoria. */
export function whatsappLink(cfg: Pick<SalesConfig, "whatsapp" | "whatsappText">, item: string) {
  if (!cfg.whatsapp) return null;
  const text = (cfg.whatsappText || "Olá! Tenho uma dúvida sobre {item}.").replaceAll("{item}", item);
  return `https://wa.me/${cfg.whatsapp}?text=${encodeURIComponent(text)}`;
}

function WaIcon({ className = "size-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={className}>
      <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38a9.9 9.9 0 0 0 4.74 1.21c5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2Zm5.8 14.13c-.24.68-1.42 1.3-1.95 1.35-.5.05-.97.23-3.27-.68-2.77-1.09-4.52-3.93-4.66-4.11-.13-.18-1.11-1.48-1.11-2.82s.7-2 .95-2.27c.25-.27.54-.34.72-.34l.52.01c.17 0 .39-.06.61.47.24.55.79 1.9.86 2.04.07.14.11.3.02.48-.09.18-.14.3-.27.46-.14.16-.29.36-.41.48-.14.14-.28.29-.12.56.16.27.71 1.17 1.52 1.9 1.05.93 1.93 1.22 2.2 1.36.27.14.43.11.59-.07.16-.18.68-.79.86-1.07.18-.27.36-.23.61-.14.25.09 1.59.75 1.86.89.27.14.45.2.52.32.07.11.07.66-.17 1.34Z" />
    </svg>
  );
}

const btn = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-bold shadow-sm transition active:scale-[.98]";

export function AccentLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return <Link href={href} className={cx(btn, "bg-brand text-brand-fg hover:brightness-110", className)}>{children}</Link>;
}

export function WhatsAppButton({ href, className, label = "Tirar dúvidas" }: { href: string | null; className?: string; label?: string }) {
  if (!href) return null;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cx(btn, "bg-[#25D366] text-[#06210F] hover:brightness-110", className)}>
      <WaIcon /> {label}
    </a>
  );
}

export function SalesPrice({ price, promo, className }: { price: number | null; promo?: number | null; className?: string }) {
  if (price === null) return <p className={cx("font-extrabold", className)}>{PRICE_UNDEFINED}</p>;
  const final = promo ?? price;
  if (final <= 0) return <p className={cx("font-extrabold text-brand", className)}>Gratuito</p>;
  return (
    <p className={cx("font-extrabold", className)}>
      {promo != null && promo < price && <s className="mr-2 text-[0.7em] font-medium text-white/60">{formatCurrency(price)}</s>}
      {formatCurrency(final)}
    </p>
  );
}

/** Capa grande com foto de fundo, título, preço, contador e botões (como uma página de campanha). */
export function SalesHero({ image, eyebrow, title, subtitle, price, offerEnd, offerLabel, actions, avatar, children }: {
  image: string | null; eyebrow?: string | null; title: string; subtitle?: ReactNode; price?: ReactNode;
  offerEnd?: Date | null; offerLabel?: string; actions?: ReactNode; avatar?: ReactNode; children?: ReactNode;
}) {
  return (
    <section className="relative isolate overflow-hidden [clip-path:polygon(0_0,100%_0,100%_94%,0_100%)] lg:[clip-path:polygon(0_0,100%_0,100%_88%,0_100%)]">
      {image ? <img src={image} alt="" className="absolute inset-0 -z-20 size-full object-cover" />
        : <div className="absolute inset-0 -z-20 bg-[radial-gradient(circle_at_80%_20%,var(--sale-accent),transparent_55%)] opacity-40" />}
      <div className="absolute inset-0 -z-10 bg-gradient-to-t from-[var(--sale-bg)] via-black/60 to-black/40 lg:bg-gradient-to-r lg:from-black/85 lg:via-black/55 lg:to-transparent" />
      <div className="mx-auto flex min-h-[78vh] max-w-6xl flex-col justify-end gap-3 px-5 pb-20 pt-16 sm:min-h-[560px] lg:pb-28">
        {avatar}
        {eyebrow && <p className="w-fit rounded bg-brand px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-brand-fg">{eyebrow}</p>}
        <h1 className="max-w-2xl text-[2rem] font-extrabold leading-[1.08] tracking-tight text-white drop-shadow sm:text-5xl">{title}</h1>
        {price}
        {subtitle && <p className="max-w-xl text-sm leading-relaxed text-white/85 sm:text-base">{subtitle}</p>}
        {offerEnd && offerEnd > new Date() && <Countdown end={offerEnd.toISOString()} label={offerLabel} />}
        {actions && <div className="mt-2 flex flex-wrap gap-3">{actions}</div>}
        {children}
      </div>
    </section>
  );
}

/** Card de produto com foto de fundo, preço, contador e botões. */
export function OfferCard({ image, title, text, kicker, price, offerEnd, offerLabel, actions, footer, href }: {
  image: string | null; title: string; text?: string | null; kicker?: ReactNode; price?: ReactNode;
  offerEnd?: Date | null; offerLabel?: string; actions?: ReactNode; footer?: ReactNode; href?: string;
}) {
  return (
    <article className="relative isolate flex min-h-[340px] flex-col items-center justify-center overflow-hidden rounded-2xl border border-white/10 px-5 py-8 text-center shadow-xl shadow-black/40">
      {image ? <img src={image} alt="" className="absolute inset-0 -z-20 size-full object-cover" loading="lazy" />
        : <div className="absolute inset-0 -z-20 bg-[radial-gradient(circle_at_30%_0%,var(--sale-accent),transparent_60%)] opacity-30" />}
      <div className="absolute inset-0 -z-10 bg-black/65" />
      {kicker}
      <h3 className="text-lg font-extrabold leading-snug text-white">{href ? <Link href={href} className="after:absolute after:inset-0 after:-z-[1]">{title}</Link> : title}</h3>
      {text && <p className="mt-2 line-clamp-3 max-w-sm text-sm text-white/80">{text}</p>}
      {price && <div className="mt-3 text-xl text-white">{price}</div>}
      {offerEnd && offerEnd > new Date() && <div className="mt-3"><Countdown end={offerEnd.toISOString()} label={offerLabel} size="sm" /></div>}
      {actions && <div className="relative mt-4 flex flex-wrap justify-center gap-2">{actions}</div>}
      {footer}
    </article>
  );
}

export function NeonTitle({ children, className, as: Tag = "h2" }: { children: ReactNode; className?: string; as?: "h1" | "h2" }) {
  return <Tag className={cx("text-3xl font-extrabold leading-[1.1] tracking-tight text-brand sm:text-4xl", className)}>{children}</Tag>;
}

const ICONS: Record<string, ReactNode> = {
  shield: <path d="M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6l-8-3Z" />,
  fire: <path d="M12 3c1 3.5 5 5.2 5 10a5 5 0 0 1-10 0c0-2.2 1.2-3.6 2.3-4.6.3 1.5 1 2.3 1.9 2.6C10.7 8.4 11 5.6 12 3Z" />,
  heart: <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Zm-3-9h2V9h2v2h2v2h-2v2h-2v-2H9v-2Z" />,
  star: <path d="m12 3 2.6 5.6 6.1.6-4.6 4.1 1.3 6L12 16.3 6.6 19.3l1.3-6L3.3 9.2l6.1-.6L12 3Z" />,
  users: <path d="M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm8 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM2 19c0-3 2.7-5 6-5s6 2 6 5H2Zm12.5 0c0-1.7-.6-3.2-1.7-4.3.9-.4 2-.7 3.2-.7 3.3 0 6 2 6 5h-7.5Z" />,
  clock: <path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm1 4v5.4l3.6 2.1-1 1.7L11 13.5V7h2Z" />,
};
export const HIGHLIGHT_ICONS = Object.keys(ICONS);

/** Destaque com ícone (ou foto) em círculo, título na cor de destaque e texto curto. */
export function HighlightCircle({ title, text, icon, image }: { title: string; text?: string | null; icon?: string; image?: string | null }) {
  return (
    <div className="flex flex-col items-center text-center">
      <span className="grid size-20 place-items-center overflow-hidden rounded-full border-2 border-brand bg-surface-2 shadow-[0_0_24px_-6px_var(--sale-accent)]">
        {image ? <img src={image} alt="" className="size-full object-cover" loading="lazy" />
          : <svg viewBox="0 0 24 24" fill="currentColor" className="size-9 text-brand" aria-hidden>{ICONS[icon ?? "star"] ?? ICONS.star}</svg>}
      </span>
      <p className="mt-3 text-sm font-extrabold text-brand">{title}</p>
      {text && <p className="mt-1 max-w-[16rem] text-xs leading-relaxed text-white/80">{text}</p>}
    </div>
  );
}

/** Divide "Título: texto" (destaques do mentor). */
export function splitHighlight(line: string) {
  const i = line.indexOf(":");
  return i > 0 ? { title: line.slice(0, i).trim(), text: line.slice(i + 1).trim() } : { title: line.trim(), text: null };
}

export function Stars({ value }: { value: number }) {
  return <span className="text-brand" aria-label={`${value} de 5 estrelas`}>{"★".repeat(value)}<span className="text-white/25">{"★".repeat(5 - value)}</span></span>;
}
