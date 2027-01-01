/* eslint-disable @next/next/no-img-element */
import { PRICE_UNDEFINED } from "@/lib/price";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { readableOn, shade } from "@/lib/color";
import { formatCurrency } from "@/lib/format";
import type { SalesConfig } from "@/server/branding";
import { cx, Slashes } from "@/components/ui";
import { brandInks } from "@/lib/theme";
import { Countdown } from "@/components/countdown";

/**
 * Visual das páginas de venda (vitrine, curso, mentor): fundo escuro, fotos reais,
 * cor de destaque, contador regressivo e botão "Tirar dúvidas" pelo WhatsApp.
 * As cores vêm de Identidade visual › Páginas de venda.
 */

const safe = (c: string, d: string) => (/^#[0-9a-fA-F]{6}$/.test(c) ? c : d);

/** Variáveis de cor do tema de vendas. Os componentes comuns (botões, campos, cartões) herdam o visual. */
export function salesVars(cfg: Pick<SalesConfig, "highlight" | "background">): CSSProperties {
  const accent = safe(cfg.highlight, "#FF8A00");
  const bg = safe(cfg.background, "#0B0B0C");
  return {
    "--brand": accent, "--brand-strong": shade(accent, 0.2), "--brand-ink": brandInks(accent).dark, "--brand-fg": readableOn(accent), "--brand-soft": shade(accent, -0.8),
    "--bg": bg, "--surface": shade(bg, 0.06), "--surface-2": shade(bg, 0.12), "--border": shade(bg, 0.18),
    "--text": "#FFFFFF", "--muted": "#B4B8C0", "--sale-accent": accent, "--sale-bg": bg,
    colorScheme: "dark",
  } as CSSProperties;
}

/** Fundo escuro de vendas. `bleed` ocupa a largura toda no celular dentro do painel. */
export function SalesTheme({ cfg, children, bleed, className }: { cfg: SalesConfig; children: ReactNode; bleed?: boolean; className?: string }) {
  return (
    <div style={salesVars(cfg)} className={cx("dark bg-bg text-ink", bleed && "-mx-4 -mt-6 -mb-24 pb-24 lg:mx-0 lg:mt-0 lg:mb-0 lg:overflow-hidden lg:pb-6", className)}>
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

const btn = "inline-flex min-h-11 items-center justify-center gap-2 px-5 py-2.5 text-[15px] font-bold transition-colors";

export function AccentLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return <Link href={href} className={cx(btn, "cut bg-brand text-brand-fg hover:bg-brand-strong", className)}>{children}</Link>;
}

export function WhatsAppButton({ href, className, label = "Tirar dúvidas" }: { href: string | null; className?: string; label?: string }) {
  if (!href) return null;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cx(btn, "border border-muted/70 text-ink hover:bg-surface-2", className)}>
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
      {promo != null && promo < price && <s className="mr-2 text-[0.7em] font-medium text-muted">{formatCurrency(price)}</s>}
      {formatCurrency(final)}
    </p>
  );
}

/**
 * Abertura das páginas de venda. `image` é foto de fundo; `poster` é a capa vertical do curso,
 * que já traz o título escrito e por isso aparece inteira ao lado do texto, nunca atrás dele.
 */
export function SalesHero({ image, poster, eyebrow, title, subtitle, price, offerEnd, offerLabel, actions, avatar, children }: {
  image?: string | null; poster?: string | null; eyebrow?: ReactNode; title: string; subtitle?: ReactNode; price?: ReactNode;
  offerEnd?: Date | null; offerLabel?: string; actions?: ReactNode; avatar?: ReactNode; children?: ReactNode;
}) {
  return (
    <section className="relative isolate overflow-hidden bg-bg">
      {image && <>
        <img src={image} alt="" className="absolute inset-y-0 right-0 -z-20 size-full object-cover object-[50%_25%] lg:w-3/5" />
        <div className="absolute inset-0 -z-10 bg-[linear-gradient(0deg,var(--sale-bg)_20%,transparent)] lg:bg-[linear-gradient(90deg,var(--sale-bg)_40%,transparent_85%)]" />
        <div className="absolute inset-0 -z-10 bg-black/45 lg:hidden" />
      </>}
      <div className={cx("mx-auto flex max-w-7xl gap-8 px-5 py-10 sm:px-8 lg:py-16", poster ? "flex-col md:flex-row-reverse md:items-center md:justify-between" : image && "min-h-[440px] items-end lg:items-center")}>
        {poster && <img src={poster} alt={`Capa do curso ${title}`} className="w-40 shrink-0 self-start sm:w-52 md:w-72 md:self-auto lg:w-[340px]" />}
        <div className="flex min-w-0 flex-col items-start gap-4">
          {avatar}
          {eyebrow && <p className="text-sm font-semibold text-brand">{eyebrow}</p>}
          <h1 className="max-w-2xl text-4xl font-extrabold text-white sm:text-5xl lg:text-[56px]">{title}</h1>
          {subtitle && <p className="max-w-[46ch] text-lg leading-relaxed text-white/85">{subtitle}</p>}
          {price}
          {offerEnd && offerEnd > new Date() && <Countdown end={offerEnd.toISOString()} label={offerLabel} />}
          {actions && <div className="mt-2 flex flex-wrap gap-3">{actions}</div>}
          {children}
        </div>
      </div>
    </section>
  );
}

/** Card de produto: imagem inteira em cima, texto, preço e botões embaixo. `cover` usa a proporção 3:4 das capas de curso. */
export function OfferCard({ image, cover, title, text, kicker, price, offerEnd, offerLabel, actions, footer, href }: {
  image: string | null; cover?: boolean; title: string; text?: string | null; kicker?: ReactNode; price?: ReactNode;
  offerEnd?: Date | null; offerLabel?: string; actions?: ReactNode; footer?: ReactNode; href?: string;
}) {
  const ratio = cover ? "aspect-[3/4]" : "aspect-[4/3]";
  return (
    <article className="group relative flex flex-col bg-surface">
      {image ? <img src={image} alt="" className={cx("w-full bg-surface-2 object-cover", ratio)} loading="lazy" />
        : <div className={cx("flex flex-col justify-end gap-3 bg-surface-2 p-5", ratio)} aria-hidden><Slashes /><span className="display line-clamp-5 text-xl font-extrabold text-white">{title}</span></div>}
      <div className="flex flex-1 flex-col gap-1.5 p-4 pb-5">
        {kicker && <div className="text-sm font-semibold text-brand">{kicker}</div>}
        <h3 className="text-lg font-bold leading-snug text-white">{href ? <Link href={href} className="after:absolute after:inset-0 group-hover:text-brand">{title}</Link> : title}</h3>
        {text && <p className="line-clamp-3 text-sm text-muted">{text}</p>}
        <div className="mt-auto space-y-3 pt-3">
          {offerEnd && offerEnd > new Date() && <Countdown end={offerEnd.toISOString()} label={offerLabel} size="sm" />}
          {price && <div className="text-xl text-white">{price}</div>}
          {actions && <div className="relative flex flex-wrap gap-2">{actions}</div>}
          {footer}
        </div>
      </div>
    </article>
  );
}

export function NeonTitle({ children, className, as: Tag = "h2" }: { children: ReactNode; className?: string; as?: "h1" | "h2" }) {
  return <Tag className={cx("flex gap-3.5 text-2xl font-extrabold leading-tight text-white sm:text-3xl", className)}><Slashes /><span className="min-w-0">{children}</span></Tag>;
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

/** Destaque com ícone (ou foto), título e texto curto. */
export function HighlightCircle({ title, text, icon, image }: { title: string; text?: string | null; icon?: string; image?: string | null }) {
  return (
    <div className="flex items-start gap-3">
      <span className="grid size-11 shrink-0 place-items-center overflow-hidden bg-surface-2">
        {image ? <img src={image} alt="" className="size-full object-cover" loading="lazy" />
          : <svg viewBox="0 0 24 24" fill="currentColor" className="size-6 text-brand" aria-hidden>{ICONS[icon ?? "star"] ?? ICONS.star}</svg>}
      </span>
      <div className="min-w-0">
        <p className="font-bold leading-snug">{title}</p>
        {text && <p className="mt-0.5 text-sm leading-relaxed text-muted">{text}</p>}
      </div>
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
