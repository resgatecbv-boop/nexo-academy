import { formatCurrency } from "@/lib/format";

/**
 * Preço final do curso. null = ainda não definido: não vende e não libera de graça.
 * Gratuito é sempre uma escolha explícita (0).
 */
export const coursePrice = (c: { priceCents: number | null; promoPriceCents: number | null }) => (c.priceCents === null ? null : c.promoPriceCents ?? c.priceCents);
export const PRICE_UNDEFINED = "Preço a definir";

/** Texto do preço para as telas. */
export const priceLabel = (cents: number | null) => (cents === null ? PRICE_UNDEFINED : cents <= 0 ? "Gratuito" : formatCurrency(cents));
