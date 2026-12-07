import Link from "next/link";
import { formatCurrency } from "@/lib/format";

/** Capa gerada a partir do nome (sem imagem enviada): gradiente na cor da marca. */
export function CourseCover({ title, label, image, className = "" }: { title: string; label?: string | null; image?: string | null; className?: string }) {
  return (
    <div className={`group relative isolate flex aspect-[16/9] items-end overflow-hidden rounded-xl bg-gradient-to-br from-brand to-brand-strong p-4 text-brand-fg ${className}`} aria-hidden>
      {image && <><img src={image} alt="" loading="lazy" className="absolute inset-0 -z-20 size-full object-cover" /><div className="absolute inset-0 -z-10 bg-gradient-to-t from-black/95 via-black/40 to-transparent" /></>}
      <div className="absolute -right-6 -top-6 size-28 rounded-full bg-white/15" />
      <div className="absolute -bottom-10 right-10 size-24 rounded-full bg-white/10" />
      <div className={`relative ${image ? "text-white" : ""}`}>
        {label && <p className="text-[11px] font-semibold uppercase tracking-wider opacity-90">{label}</p>}
        <p className="line-clamp-2 text-lg font-bold leading-tight">{title}</p>
      </div>
    </div>
  );
}

export function PriceTag({ price, promo, className = "" }: { price: number; promo: number | null; className?: string }) {
  const final = promo ?? price;
  if (final <= 0) return <span className={`font-bold text-emerald-700 dark:text-emerald-400 ${className}`}>Gratuito</span>;
  return (
    <span className={className}>
      {promo != null && promo < price && <s className="mr-1.5 text-sm font-normal text-muted">{formatCurrency(price)}</s>}
      <span className="font-bold">{formatCurrency(final)}</span>
    </span>
  );
}

export function CourseCard({ href, title, subtitle, category, meta, price, promo }: { href: string; title: string; subtitle?: string | null; category?: string | null; meta: string; price: number; promo: number | null }) {
  return (
    <Link href={href} className="group flex flex-col overflow-hidden rounded-2xl border border-line bg-surface p-3 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
      <CourseCover title={title} label={category} />
      <div className="flex flex-1 flex-col px-1 pt-3">
        <h3 className="font-semibold leading-snug group-hover:text-brand">{title}</h3>
        {subtitle && <p className="mt-1 line-clamp-2 text-sm text-muted">{subtitle}</p>}
        <p className="mt-2 text-xs text-muted">{meta}</p>
        <div className="mt-auto pt-3"><PriceTag price={price} promo={promo} /></div>
      </div>
    </Link>
  );
}
