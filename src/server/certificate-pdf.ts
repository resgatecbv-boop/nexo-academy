import { readFile } from "node:fs/promises";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import QRCode from "qrcode";
import { PDFDocument, PDFDict, PDFName, PDFOperator, clip, closePath, endPath, lineTo, moveTo, popGraphicsState, pushGraphicsState, radians, rgb, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib";
import { brandInks } from "@/lib/theme";
import { hexToRgb, readableOn, shade } from "@/lib/color";
import { certificateArea } from "@/lib/certificate-area";
import { sniffImage } from "@/lib/storage";

/**
 * Desenho do certificado (A4 paisagem). Medidas em milímetros, com a origem no canto de cima à esquerda.
 * As cores e o logotipo são da empresa; as fotos e o selo da Nexo só entram com `nexoArt`.
 */
export type CertificateDrawing = {
  code: string; url: string; title: string; studentName: string; companyName: string;
  /** Texto já preenchido; trechos entre ** saem em negrito. `lead` é a linha pequena acima do nome. */
  lead: string; body: string; notes: string[]; issuedAt: string;
  signers: { name: string; role: string }[];
  syllabus: string | null; facts: [string, string][]; closing: string[];
  watermark: string | null;
  primary: string; accent: string;
  /** `onColor`: logotipo claro, feito para fundo escuro ou colorido. */
  logo: { data: Buffer; onColor: boolean } | null;
  nexoArt: boolean;
};

const MM = 841.89 / 297;
const W = 297, H = 210;
const INK = "#0B0B0C", MUTED = "#4A4E57";
const asset = (f: string) => readFile(path.join(process.cwd(), "public/brand/certificado", f));
const col = (hex: string) => { const c = hexToRgb(hex); return rgb(c.r / 255, c.g / 255, c.b / 255); };
const n2 = (v: number) => v.toFixed(2);

type Point = [number, number];
type Run = { text: string; bold: boolean };

// ---------- texto

/** Troca quebras e sinais de controle por espaço e tira o que a fonte não desenha (ex.: emoji). */
function clean(text: string, font: PDFFont) {
  const known = glyphs(font);
  return [...text.normalize("NFC").replace(/\s+/g, " ")].filter((ch) => known.has(ch.codePointAt(0)!)).join("").trim();
}
const glyphCache = new WeakMap<PDFFont, Set<number>>();
function glyphs(font: PDFFont) {
  let s = glyphCache.get(font);
  if (!s) glyphCache.set(font, (s = new Set(font.getCharacterSet())));
  return s;
}

/** Corta uma palavra maior que a linha, para nada vazar da página. */
function splitWord(word: string, font: PDFFont, size: number, width: number) {
  const parts: string[] = [];
  let cur = "";
  for (const ch of word) {
    if (cur && font.widthOfTextAtSize(cur + ch, size) > width) { parts.push(cur); cur = ch; } else cur += ch;
  }
  return [...parts, cur];
}

/** Quebra um texto com **negrito** em linhas de até `width` pontos. */
function wrapRich(text: string, regular: PDFFont, bold: PDFFont, size: number, width: number) {
  const lines: Run[][] = [];
  for (const para of text.split("\n")) {
    let line: Run[] = [], used = 0;
    // Cada palavra pode ter pedaços com e sem negrito colados, como "**NR-35**,".
    const words: Run[][] = [[]];
    para.split("**").forEach((chunk, i) => {
      chunk.split(/(\s+)/).forEach((piece) => {
        if (!piece) return;
        if (/^\s+$/.test(piece)) { if (words[words.length - 1].length) words.push([]); return; }
        const t = clean(piece, regular);
        if (t) words[words.length - 1].push({ text: t, bold: i % 2 === 1 });
      });
    });
    const measure = (r: Run) => (r.bold ? bold : regular).widthOfTextAtSize(r.text, size);
    const space = regular.widthOfTextAtSize(" ", size);
    for (const word of words.filter((w) => w.length)) {
      const w = word.reduce((s, r) => s + measure(r), 0);
      if (w > width) {
        for (const r of word) for (const text of splitWord(r.text, r.bold ? bold : regular, size, width)) { if (line.length) lines.push(line); line = [{ text, bold: r.bold }]; used = measure(line[0]); }
        continue;
      }
      if (line.length && used + space + w > width) { lines.push(line); line = []; used = 0; }
      if (line.length) { line.push({ text: " ", bold: false }); used += space; }
      line.push(...word); used += w;
    }
    lines.push(line);
  }
  return lines;
}

// ---------- desenho

class Sheet {
  constructor(readonly page: PDFPage, readonly regular: PDFFont, readonly bold: PDFFont) {}
  path(d: string, o: { fill?: string; stroke?: string; width?: number; opacity?: number; x?: number; y?: number; scale?: number }) {
    this.page.drawSvgPath(d, {
      x: (o.x ?? 0) * MM, y: (H - (o.y ?? 0)) * MM, scale: (o.scale ?? 1) * MM,
      ...(o.fill ? { color: col(o.fill), opacity: o.opacity ?? 1 } : {}),
      ...(o.stroke ? { borderColor: col(o.stroke), borderWidth: o.width ?? 0.3, borderOpacity: o.opacity ?? 1 } : {}),
    });
  }
  poly(pts: Point[], fill: string) { this.path(`M${pts.map((p) => p.map(n2).join(" ")).join("L")}Z`, { fill }); }
  text(t: string, x: number, y: number, size: number, o: { font?: PDFFont; color?: string; spacing?: number } = {}) {
    const font = o.font ?? this.regular;
    const s = clean(t, font);
    if (!o.spacing) return void this.page.drawText(s, { x: x * MM, y: (H - y) * MM, size, font, color: col(o.color ?? INK) });
    let at = x * MM;
    for (const ch of s) { this.page.drawText(ch, { x: at, y: (H - y) * MM, size, font, color: col(o.color ?? INK) }); at += font.widthOfTextAtSize(ch, size) + o.spacing; }
  }
  rich(line: Run[], x: number, y: number, size: number, color = INK) {
    let at = x * MM;
    for (const r of line) {
      const font = r.bold ? this.bold : this.regular;
      this.page.drawText(r.text, { x: at, y: (H - y) * MM, size, font, color: col(color) });
      at += font.widthOfTextAtSize(r.text, size);
    }
  }
  image(img: PDFImage, x: number, y: number, w: number, h: number) { this.page.drawImage(img, { x: x * MM, y: (H - y - h) * MM, width: w * MM, height: h * MM }); }
  /** Encaixa a imagem numa caixa, alinhada à direita e centrada na altura. */
  fit(img: PDFImage, right: number, y: number, w: number, h: number) {
    const s = Math.min(w / img.width, h / img.height);
    this.image(img, right - img.width * s, y + (h - img.height * s) / 2, img.width * s, img.height * s);
  }
  clipped(pts: Point[], draw: () => void) {
    this.page.pushOperators(pushGraphicsState(), ...pts.map(([x, y], i) => (i ? lineTo : moveTo)(x * MM, (H - y) * MM)), closePath(), clip(), endPath());
    draw();
    this.page.pushOperators(popGraphicsState());
  }
  /** Degradê linear entre dois pontos, recortado no polígono (a pdf-lib não tem degradê pronto). */
  gradient(pts: Point[], from: Point, to: Point, a: string, b: string) {
    const ctx = this.page.doc.context;
    const c = (hex: string) => { const v = hexToRgb(hex); return [v.r / 255, v.g / 255, v.b / 255]; };
    const ref = ctx.register(ctx.obj({
      ShadingType: 2, ColorSpace: "DeviceRGB", Coords: [from[0] * MM, (H - from[1]) * MM, to[0] * MM, (H - to[1]) * MM], Extend: [true, true],
      Function: { FunctionType: 2, Domain: [0, 1], C0: c(a), C1: c(b), N: 1 },
    }));
    const res = this.page.node.normalizedEntries().Resources;
    let dict = res.lookupMaybe(PDFName.of("Shading"), PDFDict);
    if (!dict) { dict = ctx.obj({}); res.set(PDFName.of("Shading"), dict); }
    const name = PDFName.of(`Sh${dict.keys().length}`);
    dict.set(name, ref);
    // "sh" (pintar degradê) faz parte do PDF, mas falta na lista de operadores da pdf-lib.
    this.clipped(pts, () => this.page.pushOperators(PDFOperator.of("sh" as Parameters<typeof PDFOperator.of>[0], [name])));
  }
}

const box = (x: number, y: number, w: number, h: number): Point[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const arc = (cx: number, cy: number, r: number) => `M${n2(cx - r)} ${n2(cy)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
function curve(n: number, f: (i: number) => Point) {
  return Array.from({ length: n + 1 }, (_, i) => (i ? "L" : "M") + f(i).map(n2).join(" ")).join("");
}
/** Linhas finas onduladas e rosácea, como em papel de segurança. */
const WAVES = Array.from({ length: 22 }, (_, k) => curve(75, (i) => { const x = i * 4; return [x, k * 10 + 5 * Math.sin(x / 31 + k * 0.35) + 4 * Math.sin(x / 13 - k * 0.5)]; })).join("");
const ROSETTE = Array.from({ length: 26 }, (_, k) => curve(140, (i) => { const t = (i / 140) * Math.PI * 2, r = 52 + 16 * Math.sin(6 * t + k * 0.24) + k * 0.9; return [100 + r * Math.cos(t), 100 + r * Math.sin(t)]; }) + "Z").join("");
const SLASHES = "M0 22L16 3L4 22ZM5 26L26 0L10 26ZM14 24L25 9L18 24Z";

/** Nome curto do curso para o anel do selo: antes da vírgula, sem passar do espaço. */
function shortTitle(title: string) {
  let t = title.split(",")[0].trim();
  while (t.length > 38 && t.includes(" ")) t = t.slice(0, t.lastIndexOf(" "));
  return t.slice(0, 38).replace(/\s+(de|da|do|das|dos|e|em|a|o|para|com)$/i, "");
}

function seal(s: Sheet, cx: number, cy: number, size: number, d: CertificateDrawing, ringFont: PDFFont, center: PDFImage | null, icon: string) {
  const k = size / 100;
  const teeth: Point[] = Array.from({ length: 80 }, (_, i) => { const t = (i / 80) * Math.PI * 2, r = (i % 2 ? 46.5 : 50) * k; return [cx + r * Math.cos(t), cy + r * Math.sin(t)]; });
  const ring = (r: number): Point[] => Array.from({ length: 72 }, (_, i) => { const t = (i / 72) * Math.PI * 2; return [cx + r * k * Math.cos(t), cy + r * k * Math.sin(t)]; });
  s.path(arc(cx, cy + 0.9, 48.5 * k), { fill: "#000000", opacity: 0.16 });
  const light = shade(d.primary, 0.3), dark = shade(d.primary, -0.16);
  const a: Point = [cx - 18 * k, cy - 46 * k], b: Point = [cx + 18 * k, cy + 46 * k];
  s.gradient(teeth, a, b, light, dark);
  s.path(arc(cx, cy, 43.5 * k), { fill: INK });
  s.path(arc(cx, cy, 42 * k), { stroke: d.accent, width: 0.5 * k });
  s.gradient(ring(31.5), a, b, light, dark);
  s.path(arc(cx, cy, 29.8 * k), { stroke: "#FFFFFF", width: 0.45 * k });
  if (center) {
    const f = Math.min(39 / center.width, 38 / center.height) * k;
    s.image(center, cx - (center.width * f) / 2, cy - (center.height * f) / 2, center.width * f, center.height * f);
  } else s.path(icon, { stroke: readableOn(d.primary), width: 1.3, x: cx - 17 * k, y: cy - 17 * k, scale: (34 * k) / 24 });

  // Texto em volta, letra por letra, fechando o círculo.
  const ringText = [...clean(`${d.companyName.slice(0, 30)} · ${shortTitle(d.title)} ·`.toUpperCase(), ringFont) + " "];
  const r = 35.3 * k * MM, full = 2 * Math.PI * r;
  const at = (size: number) => ringText.map((ch) => ringFont.widthOfTextAtSize(ch, size));
  let fs = 5.8 * k * MM;
  const total = at(fs).reduce((x, y) => x + y, 0);
  if (total > full * 0.9) fs *= (full * 0.9) / total;
  const widths = at(fs), gap = (full - widths.reduce((x, y) => x + y, 0)) / ringText.length;
  let run = 0;
  ringText.forEach((ch, i) => {
    const t = Math.PI - (run + widths[i] / 2) / r; // começa à esquerda e anda no sentido do relógio
    const rot = t - Math.PI / 2;
    const px = cx * MM + r * Math.cos(t) - (widths[i] / 2) * Math.cos(rot), py = (H - cy) * MM + r * Math.sin(t) - (widths[i] / 2) * Math.sin(rot);
    if (ch !== " ") s.page.drawText(ch, { x: px, y: py, size: fs, font: ringFont, color: rgb(1, 1, 1), rotate: radians(rot) });
    run += widths[i] + gap;
  });
}

export async function drawCertificate(d: CertificateDrawing) {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const [regular, bold, display] = await Promise.all(["regular", "negrito", "titulo"].map(async (f) => pdf.embedFont(await asset(`archivo-${f}.ttf`), { subset: true })));
  pdf.setTitle(`Certificado - ${d.title}`); pdf.setAuthor(d.companyName); pdf.setSubject(`Código ${d.code}`); pdf.setLanguage("pt-BR");
  const area = certificateArea(d.title);
  const { primary, accent } = d;
  const light = brandInks(primary);
  const kind = d.logo && sniffImage(d.logo.data);
  const logo = d.logo && kind?.mime === "image/png" ? await pdf.embedPng(d.logo.data) : d.logo && kind?.mime === "image/jpeg" ? await pdf.embedJpg(d.logo.data) : null;
  const logoOnColor = !!d.logo?.onColor;
  const center = d.nexoArt ? await pdf.embedPng(await asset("selo.png")) : null;

  const newSheet = () => {
    const s = new Sheet(pdf.addPage([W * MM, H * MM]), regular, bold);
    s.path(WAVES, { stroke: primary, width: 0.22, opacity: 0.2 });
    return s;
  };
  const stamp = (s: Sheet) => {
    if (!d.watermark) return;
    const size = 90, w = display.widthOfTextAtSize(d.watermark, size);
    s.page.drawText(d.watermark, { x: (W * MM - w) / 2, y: (H / 2) * MM - 30, size, font: display, color: rgb(0.8, 0.1, 0.1), opacity: 0.28 });
  };

  // ---------- frente
  const s = newSheet();
  s.path(ROSETTE, { stroke: primary, width: 0.35, opacity: 0.16, x: 147, y: 45, scale: 0.71 });
  s.path(area.icon, { stroke: primary, width: 1.1, opacity: 0.1, x: 181, y: 79, scale: 74 / 24 });
  s.path("M104.6 6H291V190L277 204H78.5", { stroke: primary, width: 0.7 });
  s.path("M106.5 8H289V189.2L276.2 202H80.6", { stroke: INK, width: 0.25 });
  s.poly([[107, 0], [111, 0], [83, 210], [79, 210]], primary);
  s.poly([[113.5, 0], [115, 0], [87, 210], [85.5, 210]], accent);
  s.poly([[117, 0], [117.6, 0], [89.6, 210], [89, 210]], INK);
  const strip: Point[] = [[0, 0], [104, 0], [76, 210], [0, 210]];
  if (d.nexoArt) {
    const photo = await pdf.embedJpg(await asset(`${area.photo}.jpg`));
    s.clipped(strip, () => s.image(photo, 0, 0, 104, 210));
  } else {
    s.gradient(strip, [0, 0], [20, 210], shade(primary, -0.72), INK);
    s.clipped(strip, () => s.path(ROSETTE, { stroke: primary, width: 0.3, opacity: 0.35, x: -42, y: -14, scale: 0.92 }));
    s.path(area.icon, { stroke: primary, width: 1, opacity: 0.9, x: 20, y: 48, scale: 56 / 24 });
  }

  // Logotipo no canto: aba colorida para logotipo claro; sem aba quando ele foi feito para papel.
  if (logoOnColor || !logo) {
    s.gradient([[250, 0], [297, 0], [297, 23], [243, 23]], [243, 0], [297, 23], shade(primary, 0.1), shade(primary, -0.06));
    if (logo) s.fit(logo, 289, 3.5, 36, 16);
    else {
      const lines = wrapRich(`**${d.companyName}**`, regular, bold, 10, 38 * MM).slice(0, 3);
      lines.forEach((l, i) => s.rich(l, 252, 12.5 - (lines.length - 1) * 2 + i * 4.2, 10, readableOn(primary)));
    }
  } else {
    s.poly(box(246, 4, 51, 24), "#FFFFFF");
    s.fit(logo, 288, 6, 40, 20);
  }

  seal(s, 93.5, 137, 40, d, bold, center, area.icon);

  s.text("CERTIFICADO", 126, 28.5, 33, { font: display });
  s.text("DE CONCLUSÃO DE TREINAMENTO", 126.5, 36.5, 10.5, { font: bold, color: light.light, spacing: 1.4 });
  s.text(d.lead, 126.5, 57.5, 12.5, { color: MUTED });
  const width = 152;
  const name = clean(d.studentName, display);
  const nameSize = Math.min(21, (21 * width * MM) / display.widthOfTextAtSize(name, 21));
  s.text(name, 126.5, 68.5, nameSize, { font: display });
  s.gradient(box(126.5, 73, width, 0.9), [126.5, 73], [126.5 + width, 73], primary, accent);

  const notes = d.notes.filter(Boolean).join(" ");
  let noteLines = notes ? wrapRich(notes, regular, bold, 8.8, width * MM) : [];
  noteLines = noteLines.slice(0, 5);
  const noteTop = 5 + noteLines.length * 4.4;
  const room = 157 - 80 - noteTop; // acima das assinaturas
  let size = 12.8;
  const lead = (v: number) => (v * 1.6) / MM;
  let lines = wrapRich(d.body, regular, bold, size, width * MM);
  while (lines.length * lead(size) > room && size > 9) { size -= 0.4; lines = wrapRich(d.body, regular, bold, size, width * MM); }
  const fits = lines.length * lead(size) <= room;
  const shown = fits ? lines : [...lines.slice(0, Math.floor(room / lead(size)) - 1), [{ text: "Texto completo na página complementar.", bold: true }]];
  let y = 80 + lead(size) * 0.72;
  for (const l of shown) { s.rich(l, 126.5, y, size); y += lead(size); }
  y += 2;
  for (const l of noteLines) { s.rich(l, 126.5, y, 8.8, MUTED); y += 4.4; }

  // Assinaturas
  const people = [{ name: d.studentName, role: "Participante" }, ...d.signers];
  const slots = people.length === 3 ? [[100, 50], [157, 57], [221, 60]] : [[110, 72], [200, 76]];
  people.forEach((p, i) => {
    const [x, w] = slots[i];
    s.poly(box(x, 166, w, 0.35), INK);
    let sy = 171;
    for (const l of wrapRich(`**${p.name}**`, regular, bold, 9, w * MM).slice(0, 2)) { s.rich(l, x, sy, 9); sy += 4; }
    for (const l of wrapRich(p.role, regular, bold, 8.4, w * MM).slice(0, 4)) { s.rich(l, x, sy, 8.4, MUTED); sy += 3.9; }
  });

  // QR Code e dados de conferência
  const qr = await pdf.embedPng(await QRCode.toBuffer(d.url, { margin: 1, width: 480, errorCorrectionLevel: "M" }));
  s.poly(box(8, 177, 25, 25), "#FFFFFF");
  s.image(qr, 8, 177, 25, 25);
  const host = d.url.replace(/^https?:\/\//, "").replace(/\/[^/]+$/, "");
  s.text("Confira a autenticidade em", 36.5, 185.5, 7, { color: "#C9CCD2" });
  const hostSize = Math.min(7, (7 * 40 * MM) / regular.widthOfTextAtSize(clean(host, regular), 7));
  s.text(host, 36.5, 189, hostSize, { color: "#FFFFFF" });
  s.text(d.code, 36.5, 195, 10, { font: bold, color: "#FFFFFF" });
  s.text(d.issuedAt, 36.5, 199.5, 7, { color: "#C9CCD2" });
  stamp(s);

  // ---------- verso: conteúdo programático e dados do treinamento
  const back = (title: string, first: boolean) => {
    const p = newSheet();
    p.path(area.icon, { stroke: primary, width: 1.1, opacity: 0.08, x: 181, y: 80, scale: 4 });
    p.path("M6 46V204H277L291 190V46", { stroke: primary, width: 0.7 });
    p.poly(box(0, 0, W, 40), INK);
    p.gradient([[0, 0], [60, 0], [49, 40], [0, 40]], [0, 0], [60, 40], shade(primary, 0.1), shade(primary, -0.1));
    if (center) p.fit(center, 43, 5, 31, 30);
    else p.path(area.icon, { stroke: readableOn(primary), width: 1.3, x: 13, y: 7, scale: 26 / 24 });
    if (logo && logoOnColor) p.fit(logo, 283, 10, 42, 20);
    p.text(title, 70, 17.5, 21, { font: display, color: "#FFFFFF" });
    wrapRich(`${d.title}${first ? "" : " (continuação)"}`, regular, regular, 11, 158 * MM).slice(0, 2).forEach((l, i) => p.rich(l, 70.3, 25.5 + i * 5, 11, light.dark));
    p.gradient(box(0, 40, W, 1.2), [0, 40], [W, 40], primary, accent);
    return p;
  };

  type Item = { lines: Run[][]; bullet: boolean };
  /** Distribui os itens em duas colunas por página, sem cortar conteúdo. */
  const paginate = (items: Item[], bottom: number) => {
    const LH = 4.95, GAP = 2.3, top = 57;
    const pages: { item: Item; col: number; y: number }[][] = [];
    // Um item maior que meia coluna é dividido, para sempre caber.
    const max = Math.max(1, Math.floor((bottom - top) / LH / 2));
    const all = items.flatMap((it) => Array.from({ length: Math.ceil(it.lines.length / max) }, (_, i) => ({ lines: it.lines.slice(i * max, (i + 1) * max), bullet: it.bullet && i === 0 })));
    const h = (it: Item) => it.lines.length * LH + GAP;
    let i = 0;
    while (i < all.length) {
      const left = all.slice(i).reduce((t, it) => t + h(it), 0);
      const fill = (limit: number) => {
        const out: { item: Item; col: number; y: number }[] = [];
        let j = i;
        for (let c = 0; c < 2; c++) for (let yy = top; j < all.length && yy + h(all[j]) - GAP <= top + limit; yy += h(all[j]), j++) out.push({ item: all[j], col: c, y: yy });
        return { out, j };
      };
      const cap = bottom - top;
      let limit = Math.min(cap, left / 2); // colunas equilibradas quando tudo cabe
      let r = fill(limit);
      while (r.j < all.length && limit < cap) { limit = Math.min(cap, limit + LH); r = fill(limit); }
      pages.push(r.out); i = r.j;
    }
    return pages.length ? pages : [[]];
  };
  const appendix = (title: string, text: string, bullets: boolean, table: boolean) => {
    const closing = d.closing.flatMap((t) => wrapRich(t, regular, bold, 8.6, 255 * MM)).slice(0, 4);
    const rows = d.facts.map(([k, v]) => ({ k, lines: wrapRich(v, regular, bold, 9.4, 195 * MM).slice(0, 2) }));
    const rowH = (r: { lines: Run[][] }) => 3.4 + r.lines.length * 4.1;
    const tableTop = 192 - closing.length * 4.3 - rows.reduce((t, r) => t + rowH(r), 0);
    const items = text.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => ({
      lines: wrapRich(bullets ? l.replace(/^([-–—•*·]|\d{1,2}[.)])\s+/, "") : l, regular, bold, 10.4, 120 * MM), bullet: bullets,
    }));
    // Cabe tudo numa página com a tabela? Se não, usa a altura toda e a tabela fica onde sobrar espaço.
    let pages = paginate(items, table ? tableTop - 6 : 192);
    if (table && pages.length > 1) {
      pages = paginate(items, 184);
      const end = Math.max(...pages[pages.length - 1].map((e) => e.y + e.item.lines.length * 4.95));
      if (end > tableTop - 2) pages.push([]);
    }
    pages.forEach((entries, i) => {
      const p = back(title, i === 0);
      for (const e of entries) {
        const x = 16 + e.col * 138.5;
        if (e.item.bullet) p.path(SLASHES, { fill: primary, x, y: e.y - 3.2, scale: 3.6 / 26 });
        e.item.lines.forEach((l, k) => p.rich(l, x + (bullets ? 6 : 0), e.y + k * 4.95, 10.4));
      }
      if (table && i === pages.length - 1) {
        let ty = tableTop;
        for (const r of rows) {
          p.text(r.k, 19, ty + 5, 9.4, { font: bold });
          r.lines.forEach((l, k) => p.rich(l, 77, ty + 5 + k * 4.1, 9.4));
          ty += rowH(r);
          p.poly(box(16, ty, 265, 0.25), "#D5D8DD");
        }
      }
      if (table) closing.forEach((l, k) => p.rich(l, 16, 199 - (closing.length - 1 - k) * 4.3, 8.6, MUTED));
      p.text(`${d.code}   ${i + 1}/${pages.length}`, 246, 199, 8, { color: MUTED });
      stamp(p);
    });
  };
  if (!fits) appendix("Texto do certificado", d.body, false, false);
  appendix(d.syllabus ? "Conteúdo programático" : "Dados do treinamento", d.syllabus ?? "", true, true);
  return pdf.save();
}
