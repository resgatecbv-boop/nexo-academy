import { inkOn, readableOn, shade } from "@/lib/color";

export type BrandColors = { primaryColor: string; secondaryColor: string; accentColor: string };

export const NEXO_ORANGE = "#FF8A00";
const SURFACE = { light: "#E9EBEE", dark: "#232529" }; // os fundos mais difíceis de cada tema (--surface-2)

/** Cor da marca como letra, no claro e no escuro. O laranja da Nexo tem os dois tons definidos no guia. */
export function brandInks(hex: string) {
  if (hex.toUpperCase() === NEXO_ORANGE) return { light: "#B84E07", dark: "#FF9A26" };
  return { light: inkOn(hex, SURFACE.light), dark: inkOn(hex, SURFACE.dark) };
}

/** Variáveis CSS da identidade visual de uma empresa. */
export function brandCss(b: BrandColors): string {
  const safe = (c: string) => (/^#[0-9a-fA-F]{6}$/.test(c) ? c : NEXO_ORANGE);
  const p = safe(b.primaryColor);
  const fg = readableOn(p);
  const ink = brandInks(p);
  const light = `--brand-ink:${ink.light};--brand-soft:${shade(p, 0.88)}`;
  // Ao passar o mouse a cor se afasta do texto do botão, para o contraste nunca cair.
  return `:root{--brand:${p};--brand-strong:${shade(p, fg === "#FFFFFF" ? -0.18 : 0.2)};--brand-fg:${fg};--brand-secondary:${safe(b.secondaryColor)};--brand-accent:${safe(b.accentColor)}}:root,.paper{${light}}.dark{--brand-ink:${ink.dark};--brand-soft:${shade(p, -0.82)}}`;
}

export const THEME_COOKIE = "nexo_theme";
