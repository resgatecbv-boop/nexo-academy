import { formatCurrency } from "@/lib/format";
import { coursePrice, PRICE_UNDEFINED } from "@/lib/price";

/** Capa gerada a partir do nome (sem imagem enviada): faixa laranja com a textura da marca. */
export function CourseCover({ title, label, className = "" }: { title: string; label?: string | null; className?: string }) {
  return (
    <div className={`brand-band flex aspect-[16/9] flex-col justify-end gap-2 overflow-hidden p-5 ${className}`} aria-hidden>
      {label && <p className="text-sm font-bold">{label}</p>}
      <p className="display line-clamp-3 text-2xl font-extrabold">{title}</p>
    </div>
  );
}

export function PriceTag({ price, promo, className = "" }: { price: number | null; promo: number | null; className?: string }) {
  const final = coursePrice({ priceCents: price, promoPriceCents: promo });
  if (price === null || final === null) return <span className={`font-bold text-muted ${className}`}>{PRICE_UNDEFINED}</span>;
  if (final <= 0) return <span className={`font-bold text-emerald-700 dark:text-emerald-400 ${className}`}>Gratuito</span>;
  return (
    <span className={className}>
      {promo != null && promo < price && <s className="mr-1.5 text-sm font-normal text-muted">{formatCurrency(price)}</s>}
      <span className="font-bold">{formatCurrency(final)}</span>
    </span>
  );
}
