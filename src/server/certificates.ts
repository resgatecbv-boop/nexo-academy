import { paperLogoKey } from "@/server/branding";
import { randomInt } from "node:crypto";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { notify } from "@/server/notifications";
import { sendMail } from "@/lib/mail";
import { storage } from "@/lib/storage";
import { invalid, notFound } from "@/lib/errors";
import { assertCan, type AuthContext } from "@/lib/rbac/context";
import { MODALITIES } from "@/server/courses";
import { NEXO_ORANGE } from "@/lib/theme";
import { drawCertificate } from "@/server/certificate-pdf";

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
          secondSignerName: s?.secondSignerName ?? null, secondSignerTitle: s?.secondSignerTitle ?? null,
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
  secondSignerName: z.string().trim().max(120).optional().transform((v) => v || null),
  secondSignerTitle: z.string().trim().max(120).optional().transform((v) => v || null),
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

const DEFAULT_BODY = "concluiu com aproveitamento o treinamento {curso}, na modalidade {modalidade}, com carga horária de {carga}, em {data}.";

/** Preenche o texto do certificado. O nome sai em destaque no alto, então "Certificamos que {aluno}" não se repete. */
function fillBody(template: string | null | undefined, v: Record<string, string>, hasWorkload: boolean) {
  const own = template?.replace(/^\s*certificamos que\s+\{aluno\}\s*,?\s*/i, "");
  const rest = own || (hasWorkload ? DEFAULT_BODY : DEFAULT_BODY.replace(", com carga horária de {carga}", ""));
  const text = rest.replaceAll("**", "").replace(/\{(aluno|curso|modalidade|carga|data)\}/g, (_, k: string) => v[k]);
  return { lead: template && own === template ? "Conferido a" : "Certificamos que", body: text };
}

export async function certificatePdf(rawCode: string) {
  const code = normalizeCode(rawCode);
  if (!code) return null;
  const c = await db.certificate.findUnique({
    where: { code },
    include: {
      company: { include: { branding: true, certificateSettings: true } },
      enrollment: { select: { practicals: { orderBy: { assessedAt: "desc" }, take: 1, select: { result: true } } } },
    },
  });
  if (!c) return null;
  const state = certificateState(c);
  const b = c.company.branding, s = c.company.certificateSettings;
  const paper = b?.logoKey ? await storage.get(paperLogoKey(b.logoKey)) : null;
  const logo = b?.logoKey ? await storage.get(b.logoKey) : null;
  const strong = (t: string) => `**${t.replaceAll("*", "")}**`;
  const hours = Math.round(c.workloadMinutes / 60);
  const workload = hours ? `${hours} ${hours === 1 ? "hora" : "horas"}` : null;
  const url = validationUrl(c.code);
  const signer = { name: c.signerName ?? c.companyName, role: c.signerTitle ?? "" };
  const facts: [string, string][] = [
    ["Conclusão", fmtDate(c.completedAt)],
    ...(workload ? [["Carga horária", workload] as [string, string]] : []),
    ["Modalidade", c.modality],
    ...(c.grade !== null ? [["Aproveitamento", `${c.grade}%`] as [string, string]] : []),
    ...(c.enrollment.practicals[0]?.result === "PASSED" ? [["Avaliação prática", "Aprovado"] as [string, string]] : []),
    ["Responsável", [signer.name, signer.role].filter(Boolean).join(". ")],
  ];
  const bytes = await drawCertificate({
    code: c.code, url, title: c.courseTitle, studentName: c.studentName, companyName: c.companyName,
    ...fillBody(s?.bodyText, { aluno: strong(c.studentName), curso: strong(c.courseTitle), modalidade: c.modality.toLowerCase().replace(/^curso /, ""), carga: workload ? strong(workload) : "carga horária conforme o plano do curso", data: fmtDate(c.completedAt) }, !!workload),
    notes: [s?.footerText ?? "", c.expiresAt ? `Válido até ${fmtShort(c.expiresAt)}.` : ""],
    issuedAt: `Emitido em ${fmtShort(c.issuedAt)}`,
    signers: [signer, ...(c.secondSignerName ? [{ name: c.secondSignerName, role: c.secondSignerTitle ?? "" }] : [])],
    syllabus: c.syllabus, facts,
    closing: [
      ...(s?.nexoArt ? ["Este certificado comprova a capacitação. A autorização para executar a atividade é responsabilidade da empresa."] : []),
      `Confira a autenticidade pelo QR Code ou pelo código, em ${url.replace(/^https?:\/\//, "")}`,
    ],
    watermark: state === "REVOKED" ? "REVOGADO" : state === "EXPIRED" ? "VENCIDO" : null,
    primary: b?.primaryColor ?? NEXO_ORANGE, accent: b?.accentColor ?? "#FFC21A",
    // Quem tem a versão "papel" usa um logotipo claro no site: ele vai sobre a cor da marca.
    logo: logo ? { data: logo, onColor: !!paper } : null,
    nexoArt: !!s?.nexoArt,
  });
  return { bytes, code: c.code, title: c.courseTitle };
}
