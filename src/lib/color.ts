/** Utilitários de cor para a identidade visual por empresa. */
function rgb(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function lum(hex: string) {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrastRatio(a: string, b: string) {
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}
/** Texto legível sobre a cor informada (branco ou quase preto). */
export function readableOn(hex: string) {
  return contrastRatio(hex, "#FFFFFF") >= contrastRatio(hex, "#1F1A17") ? "#FFFFFF" : "#1F1A17";
}
/** Escurece/clareia uma cor (fator -1..1). */
export function shade(hex: string, f: number) {
  const out = rgb(hex).map((v) => Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f));
  return "#" + out.map((v) => v.toString(16).padStart(2, "0")).join("");
}

/**
 * Versão da cor para letras e ícones sobre um fundo: escurece (fundo claro) ou clareia (fundo escuro)
 * só o necessário para chegar ao contraste mínimo.
 */
export function inkOn(hex: string, background: string, min = 4.5) {
  const step = lum(background) > 0.4 ? -0.06 : 0.06;
  let out = hex;
  for (let i = 1; i <= 16 && contrastRatio(out, background) < min; i++) out = shade(hex, step * i);
  return out;
}

export function hexToRgb(hex: string) {
  const [r, g, b] = /^#[0-9a-f]{6}$/i.test(hex) ? rgb(hex) : [255, 138, 0];
  return { r, g, b };
}
