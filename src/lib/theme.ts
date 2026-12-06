import { readableOn, shade } from "@/lib/color";

export type BrandColors = { primaryColor: string; secondaryColor: string; accentColor: string };

/** Variáveis CSS da identidade visual de uma empresa. */
export function brandCss(b: BrandColors): string {
  const safe = (c: string) => (/^#[0-9a-fA-F]{6}$/.test(c) ? c : "#E0600A");
  const p = safe(b.primaryColor);
  return `:root{--brand:${p};--brand-strong:${shade(p, -0.18)};--brand-fg:${readableOn(p)};--brand-secondary:${safe(b.secondaryColor)};--brand-accent:${safe(b.accentColor)};--brand-soft:${shade(p, 0.9)}}.dark{--brand-soft:${shade(p, -0.78)}}`;
}

export const THEME_COOKIE = "nexo_theme";
