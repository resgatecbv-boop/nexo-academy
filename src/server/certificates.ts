import { paperLogoKey } from "@/server/branding";
import { randomInt } from "node:crypto";
import { z } from "zod";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import QRCode from "qrcode";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { notify } from "@/server/notifications";
import { sendMail } from "@/lib/mail";
import { storage, sniffImage } from "@/lib/storage";
import { invalid, notFound } from "@/lib/errors";
import { assertCan, type AuthContext } from "@/lib/rbac/context";
import { MODALITIES } from "@/server/courses";
import { hexToRgb } from "@/lib/color";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // sem 0/O, 1/I

export function newCertificateCode() {
  const pick = () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  return `${pick()}-${pick()}-${pick()}`;
}

export function normalizeCode(raw: string) {
  const c = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return c.length === 12 ? `${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8)}` : null;
}

const appUrl = () => (process.env.APP_URL || process.env.RENDER_EXTERNAL_URL || "http://localhost:3000").replace(/\/$/, "");
export const validationUrl = (code: string) => `${appUrl()}/validar/${code}`;

/** Emite o certificado de uma matrícula concluída. Idempotente: um certificado por matrícula. */
export async function issueCertificate(enrollmentId: string, grade: number | null) {
  const existing = await db.certificate.findUnique({ where: { enrollmentId } });
  if (existing) return existing;
  const e = await db.enrollment.findUniqueOrThrow({
    where: { id: enrollmentId },
    include: { user: { select: { name: true, email: true } }, course: true, company: { include: { branding: true, certificateSettings: true } } },
  });
  const c = e.course;
  const s = e.company.certificateSettings;
  const completedAt = e.completedAt ?? new Date();
  const expiresAt = c.certificateValidityMonths ? addMonths(completedAt, c.certificateValidityMonths) : null;
  for (let i = 0; i < 5; i++) {
    try {
      const cert = await db.certificate.create({
        data: {
          code: newCertificateCode(), companyId: e.companyId, userId: e.userId, courseId: c.id, enrollmentId,
          studentName: e.user.name, courseTitle: c.title, workloadMinutes: c.workloadMinutes, grade, modality: MODALITIES[c.modality],
          companyName: e.company.branding?.displayName ?? e.company.name, signerName: s?.signerName ?? null, signerTitle: s?.signerTitle ?? null,
          syllabus: c.syllabus, completedAt, expiresAt,
        },
      });
      await notify(db, e.companyId, [e.userId], { kind: "certificate", title: "Certificado emitido", body: `Parabéns! Seu certificado de "${c.title}" está pronto.`, url: "/certificados" }).catch(() => undefined);
      await audit({ action: "certificate.issued", companyId: e.companyId, actorUserId: e.userId, entityType: "certificate", entityId: cert.id, metadata: { code: cert.code, course: c.title } });
      await sendMail({
        to: e.user.email, subject: `Seu certificado: ${c.title}`,
        text: `Olá, ${e.user.name.split(" ")[0]}!\n\nParabéns pela conclusão do curso "${c.title}". Seu certificado já está disponível na área "Meus certificados".\n\nCódigo de validação: ${cert.code}\nValidação pública: ${validationUrl(cert.code)}\n`,
      }).catch(() => undefined);
      return cert;
    } catch (err) {
      const code = (err as { code?: string; meta?: { target?: string[] } }).code;
      if (code === "P2002") {
        const again = await db.certificate.findUnique({ where: { enrollmentId } });
        if (again) return again; // emitido em paralelo
        continue; // colisão de código: tenta outro
      }
      throw err;
    }
  }
  throw new Error("Não foi possível gerar um código de certificado único.");
}

function addMonths(d: Date, m: number) {
  const r = new Date(d);
  r.setMonth(r.getMonth() + m);
  return r;
}

export function certificateState(c: { status: string; expiresAt: Date | null }) {
  if (c.status === "REVOKED") return "REVOKED" as const;
  if (c.expiresAt && c.expiresAt < new Date()) return "EXPIRED" as const;
  return "VALID" as const;
}

/** Dados públicos para a página de validação (sem e-mail, CPF ou outros dados pessoais). */
export async function verifyCertificate(rawCode: string) {
  const code = normalizeCode(rawCode);
  if (!code) return null;
  const c = await db.certificate.findUnique({ where: { code } });
  if (!c) return null;
  return {
    code: c.code, studentName: c.studentName, courseTitle: c.courseTitle, workloadMinutes: c.workloadMinutes, modality: c.modality,
    companyName: c.companyName, issuedAt: c.issuedAt, completedAt: c.completedAt, expiresAt: c.expiresAt, grade: c.grade,
    state: certificateState(c), revokedReason: c.status === "REVOKED" ? c.revokedReason : null,
  };
}

export async function myCertificates(ctx: AuthContext) {
  return db.certificate.findMany({ where: { userId: ctx.userId }, orderBy: { issuedAt: "desc" } });
}

export async function listCertificates(ctx: AuthContext, opts: { q?: string; filter?: string } = {}) {
  assertCan(ctx, "certificates.manage");
  const soon = new Date(Date.now() + 60 * 86_400_000);
  const where: Prisma.CertificateWhereInput = {
    companyId: ctx.companyId!,
    ...(opts.filter === "vencendo" ? { status: "VALID", expiresAt: { gte: new Date(), lte: soon } } : {}),
    ...(opts.filter === "vencidos" ? { status: "VALID", expiresAt: { lt: new Date() } } : {}),
    ...(opts.filter === "revogados" ? { status: "REVOKED" } : {}),
    ...(opts.q ? { OR: [{ studentName: { contains: opts.q, mode: "insensitive" } }, { courseTitle: { contains: opts.q, mode: "insensitive" } }, { code: { contains: opts.q.toUpperCase() } }] } : {}),
  };
  return db.certificate.findMany({ where, orderBy: { issuedAt: "desc" }, take: 300 });
}

export async function revokeCertificate(ctx: AuthContext, id: string, reasonInput: unknown) {
  assertCan(ctx, "certificates.manage");
  const reason = z.string().trim().min(5, "Informe o motivo (mínimo 5 caracteres).").max(500).parse(reasonInput);
  const c = await db.certificate.findFirst({ where: { id, companyId: ctx.companyId! } });
  if (!c) throw notFound();
  if (c.status === "REVOKED") throw invalid("Este certificado já está revogado.");
  await db.certificate.update({ where: { id }, data: { status: "REVOKED", revokedAt: new Date(), revokedReason: reason } });
  await audit({ action: "certificate.revoked", companyId: c.companyId, actorUserId: ctx.userId, entityType: "certificate", entityId: id, metadata: { code: c.code, reason }, ip: ctx.ip, userAgent: ctx.userAgent });
}

export const settingsSchema = z.object({
  signerName: z.string().trim().max(120).optional().transform((v) => v || null),
  signerTitle: z.string().trim().max(120).optional().transform((v) => v || null),
  bodyText: z.string().trim().max(1000).optional().transform((v) => v || null),
  footerText: z.string().trim().max(500).optional().transform((v) => v || null),
});

export async function getSettings(ctx: AuthContext) {
  assertCan(ctx, "certificates.manage");
  return db.certificateSettings.findUnique({ where: { companyId: ctx.companyId! } });
}

export async function saveSettings(ctx: AuthContext, input: unknown) {
  assertCan(ctx, "certificates.manage");
  const d = settingsSchema.parse(input);
  await db.certificateSettings.upsert({ where: { companyId: ctx.companyId! }, create: { companyId: ctx.companyId!, ...d }, update: d });
  await audit({ action: "certificate.settings_updated", companyId: ctx.companyId, actorUserId: ctx.userId, entityType: "company", entityId: ctx.companyId! });
}

/** Avisa por e-mail os certificados que vencem nos próximos 30 dias (uma vez). Chamado pelo worker. */
export async function notifyExpiring() {
  const soon = new Date(Date.now() + 30 * 86_400_000);
  const rows = await db.certificate.findMany({
    where: { status: "VALID", expiryNotifiedAt: null, expiresAt: { gte: new Date(), lte: soon } },
    include: { user: { select: { email: true, name: true } } }, take: 200,
  });
  for (const c of rows) {
    // Já refez o curso: o certificado novo dispensa o aviso do antigo.
    const newer = await db.certificate.count({ where: { userId: c.userId, courseId: c.courseId, status: "VALID", completedAt: { gt: c.completedAt } } });
    if (!newer) await sendMail({
      to: c.user.email, subject: `Seu certificado vence em breve: ${c.courseTitle}`,
      text: `Olá, ${c.user.name.split(" ")[0]}.\n\nSeu certificado do curso "${c.courseTitle}" vence em ${c.expiresAt!.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}. Procure a reciclagem para manter a sua habilitação em dia.\n\nCódigo: ${c.code}\n`,
    }).catch(() => undefined);
    await db.certificate.update({ where: { id: c.id }, data: { expiryNotifiedAt: new Date() } });
  }
  return rows.length;
}

// ============================================================ PDF

const fmtDate = (d: Date) => d.toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric", timeZone: "America/Sao_Paulo" });
const fmtShort = (d: Date) => d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

/** As fontes padrão do PDF usam WinAnsi: troca caracteres fora dela. */
function safe(t: string) {
  return t.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[^\x0A\x20-\x7E\xA0-\xFF–—•€]/g, "");
}

function wrap(text: string, font: PDFFont, size: number, width: number) {
  const lines: string[] = [];
  for (const para of safe(text).split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const test = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(test, size) > width && line) { lines.push(line); line = word; } else line = test;
    }
    lines.push(line);
  }
  return lines;
}

function centered(page: PDFPage, text: string, y: number, font: PDFFont, size: number, color = rgb(0.12, 0.1, 0.09)) {
  const t = safe(text);
  const measured = font.widthOfTextAtSize(t, size);
  size = measured > page.getWidth() - 100 ? size * (page.getWidth() - 100) / measured : size;
  const w = font.widthOfTextAtSize(t, size);
  page.drawText(t, { x: (page.getWidth() - w) / 2, y, size, font, color });
}

export async function certificatePdf(rawCode: string) {
  const code = normalizeCode(rawCode);
  if (!code) return null;
  const c = await db.certificate.findUnique({ where: { code }, include: { company: { include: { branding: true, certificateSettings: true } } } });
  if (!c) return null;
  const state = certificateState(c);
  const brand = hexToRgb(c.company.branding?.primaryColor ?? "#FF8A00");
  const color = rgb(brand.r / 255, brand.g / 255, brand.b / 255);
  const pdf = await PDFDocument.create();
  pdf.setTitle(safe(`Certificado - ${c.courseTitle}`));
  pdf.setAuthor(safe(c.companyName));
  pdf.setSubject(`Código ${c.code}`);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const page = pdf.addPage([842, 595]); // A4 paisagem
  const W = page.getWidth(), H = page.getHeight();
  page.drawRectangle({ x: 18, y: 18, width: W - 36, height: H - 36, borderColor: color, borderWidth: 3 });
  page.drawRectangle({ x: 26, y: 26, width: W - 52, height: H - 52, borderColor: color, borderWidth: 0.8, borderOpacity: 0.65 });

  for (const x of [34, W - 86]) for (const y of [34, H - 86]) {
    page.drawRectangle({ x, y, width: 52, height: 4, color });
    page.drawRectangle({ x: x === 34 ? x : x + 48, y, width: 4, height: 52, color });
  }
  // logotipo da empresa (PNG ou JPEG)
  const logoKey = c.company.branding?.logoKey;
  let logoDrawn = false;
  if (logoKey) {
    const data = (await storage.get(paperLogoKey(logoKey))) ?? (await storage.get(logoKey));
    const kind = data && sniffImage(data);
    if (data && kind && (kind.mime === "image/png" || kind.mime === "image/jpeg")) {
      const img = kind.mime === "image/png" ? await pdf.embedPng(data) : await pdf.embedJpg(data);
      const s = Math.min(180 / img.width, 60 / img.height);
      logoDrawn = true;
      page.drawImage(img, { x: (W - img.width * s) / 2, y: H - 60 - img.height * s, width: img.width * s, height: img.height * s });
    }
  }
  if (!logoDrawn) {
    centered(page, c.companyName, H - 90, bold, 20, color);
  }

  centered(page, "CERTIFICADO", H - 165, bold, 40, color);
  centered(page, "DE CONCLUSÃO", H - 190, regular, 14);

  const hours = Math.round(c.workloadMinutes / 60);
  const template = c.company.certificateSettings?.bodyText
    ?? "Certificamos que {aluno} concluiu com aproveitamento o curso {curso}, na modalidade {modalidade}, com carga horária de {carga}, em {data}.";
  const body = template
    .replaceAll("{aluno}", c.studentName).replaceAll("{curso}", `"${c.courseTitle}"`).replaceAll("{modalidade}", c.modality.toLowerCase())
    .replaceAll("{carga}", hours ? `${hours} horas` : "carga horária conforme o plano do curso").replaceAll("{data}", fmtDate(c.completedAt));
  centered(page, c.studentName, H - 250, bold, 28, color);
  page.drawLine({ start: { x: W / 2 - 220, y: H - 260 }, end: { x: W / 2 + 220, y: H - 260 }, thickness: 0.6, color: rgb(0.6, 0.6, 0.6) });
  let y = H - 295;
  let bodySize = 14;
  let bodyLines = wrap(body, regular, bodySize, 670);
  while (bodyLines.length * (bodySize + 3) > 120 && bodySize > 8) { bodySize--; bodyLines = wrap(body, regular, bodySize, 670); }
  const overflow = bodyLines.length * (bodySize + 3) > 120;
  for (const line of (overflow ? bodyLines.slice(0, 9) : bodyLines)) { centered(page, line, y, regular, bodySize); y -= bodySize + 3; }
  if (overflow) { centered(page, "Texto completo na página complementar.", 180, regular, 9); }
  if (c.grade !== null) { centered(page, `Aproveitamento: ${c.grade}%`, y - 4, regular, 12); y -= 22; }

  // assinatura
  const sy = 125;
  page.drawLine({ start: { x: 120, y: sy }, end: { x: 360, y: sy }, thickness: 0.8, color: rgb(0.2, 0.2, 0.2) });
  const signer = c.signerName ?? c.companyName;
  page.drawText(safe(signer), { x: 240 - regular.widthOfTextAtSize(safe(signer), 11) / 2, y: sy - 15, size: 11, font: bold });
  if (c.signerTitle) page.drawText(safe(c.signerTitle), { x: 240 - regular.widthOfTextAtSize(safe(c.signerTitle), 10) / 2, y: sy - 29, size: 10, font: regular });

  // QR Code e dados de validação
  const url = validationUrl(c.code);
  const qr = await pdf.embedPng(await QRCode.toBuffer(url, { margin: 1, width: 240, errorCorrectionLevel: "M" }));
  page.drawImage(qr, { x: W - 190, y: 60, width: 100, height: 100 });
  const info = [`Código: ${c.code}`, `Emitido em ${fmtShort(c.issuedAt)}`, c.expiresAt ? `Válido até ${fmtShort(c.expiresAt)}` : "Sem data de vencimento", `Valide em ${url.replace(/^https?:\/\//, "")}`];
  let iy = 150;
  for (const t of info) { const s = safe(t); page.drawText(s, { x: W - 205 - regular.widthOfTextAtSize(s, 9), y: iy, size: 9, font: regular, color: rgb(0.3, 0.3, 0.3) }); iy -= 13; }
  const footer = c.company.certificateSettings?.footerText;
  if (footer) for (const [i, line] of wrap(footer, regular, 8, 520).slice(0, 3).entries()) page.drawText(line, { x: 60, y: 50 - i * 10, size: 8, font: regular, color: rgb(0.4, 0.4, 0.4) });

  if (state !== "VALID") {
    const label = state === "REVOKED" ? "REVOGADO" : "VENCIDO";
    page.drawText(label, { x: W / 2 - bold.widthOfTextAtSize(label, 90) / 2, y: H / 2 - 30, size: 90, font: bold, color: rgb(0.8, 0.1, 0.1), opacity: 0.25 });
  }

  // Páginas complementares sem truncar o conteúdo programático.
  function appendix(title: string, text: string) {
    const lines = wrap(text, regular, 10, 720);
    for (let offset = 0; offset < lines.length; offset += 30) {
      const back = pdf.addPage([842, 595]);
      back.drawRectangle({x:18,y:18,width:806,height:559,borderWidth:1,borderColor:color});
      back.drawText(title, { x: 60, y: 530, size: 16, font: bold, color });
      back.drawText(safe(c!.code), { x: 60, y: 508, size: 10, font: regular });
      lines.slice(offset,offset+30).forEach((line,i)=>back.drawText(line,{x:60,y:480-i*14,size:10,font:regular}));
    }
  }
  if (overflow) appendix("TEXTO COMPLEMENTAR DO CERTIFICADO", body);
  if (c.syllabus) appendix("CONTEÚDO PROGRAMÁTICO", c.syllabus);
  return { bytes: await pdf.save(), code: c.code, title: c.courseTitle };
}
