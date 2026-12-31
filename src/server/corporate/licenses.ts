import { currentKey, isFinished, openNewEdition } from "@/server/enrollments";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { invalid, notFound } from "@/lib/errors";
import { assertCan, type AuthContext } from "@/lib/rbac/context";
import { appUrl, sendMail } from "@/lib/mail";
import { employeeScope, orgAccess } from "./orgs";
import { complianceRows } from "./compliance";

type Tx = Prisma.TransactionClient;

export async function listLicenses(ctx: AuthContext, orgId: string) {
  await orgAccess(ctx, orgId);
  return db.orgLicense.findMany({ where: { orgId }, orderBy: { createdAt: "desc" }, include: { course: { select: { id: true, title: true } }, order: { select: { number: true, status: true } } } });
}

/** Saldo de licenças por curso (somente válidas). */
export async function licenseBalance(orgId: string) {
  const rows = await db.orgLicense.findMany({ where: { orgId, revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] }, include: { course: { select: { id: true, title: true } } } });
  const map = new Map<string, { courseId: string; title: string; total: number; used: number }>();
  for (const l of rows) {
    const cur = map.get(l.courseId) ?? { courseId: l.courseId, title: l.course.title, total: 0, used: 0 };
    cur.total += l.total; cur.used += l.used; map.set(l.courseId, cur);
  }
  return [...map.values()].sort((a, b) => a.title.localeCompare(b.title, "pt-BR"));
}

const grantSchema = z.object({
  courseId: z.string().min(1, "Escolha o curso."),
  quantity: z.coerce.number().int().min(1, "Mínimo 1 licença.").max(10000),
  note: z.string().trim().min(3, "Informe o contrato ou a justificativa.").max(300),
  expiresAt: z.string().trim().optional().transform((v) => (v ? new Date(`${v}T23:59:59-03:00`) : null)),
});

/** Concessão pela escola (contrato fora da plataforma): registrada na auditoria. */
export async function grantLicenses(ctx: AuthContext, orgId: string, input: unknown) {
  assertCan(ctx, "corporate.admin");
  const s = await orgAccess(ctx, orgId);
  const d = grantSchema.parse(input);
  const course = await db.course.findFirst({ where: { id: d.courseId, companyId: s.org.companyId, isTemplate: false } });
  if (!course) throw invalid("Curso inválido.");
  const l = await db.orgLicense.create({ data: { orgId, courseId: d.courseId, total: d.quantity, note: d.note, expiresAt: d.expiresAt } });
  await audit({ action: "corporate.licenses_granted", companyId: ctx.companyId, actorUserId: ctx.userId, entityType: "client_org", entityId: orgId, metadata: { courseId: d.courseId, quantity: d.quantity, note: d.note } });
  return l;
}

/** Licenças de um pedido pago (chamado na confirmação do pagamento). Idempotente. */
export async function grantLicensesForOrder(tx: Tx, order: { id: string; clientOrgId: string | null; items: { courseId: string | null; quantity: number }[] }) {
  if (!order.clientOrgId) return;
  if (await tx.orgLicense.findFirst({ where: { orderId: order.id } })) return;
  for (const it of order.items) {
    if (it.courseId) await tx.orgLicense.create({ data: { orgId: order.clientOrgId, courseId: it.courseId, total: it.quantity, orderId: order.id } });
  }
}

/** Reembolso: licenças revogadas e matrículas ainda não concluídas feitas com elas canceladas. */
export async function revokeLicensesForOrder(tx: Tx, orderId: string) {
  const ls = await tx.orgLicense.findMany({ where: { orderId, revokedAt: null }, select: { id: true } });
  if (!ls.length) return;
  const ids = ls.map((l) => l.id);
  await tx.orgLicense.updateMany({ where: { id: { in: ids } }, data: { revokedAt: new Date() } });
  await tx.enrollment.updateMany({ where: { licenseId: { in: ids }, status: "ACTIVE" }, data: { status: "CANCELLED", cancelledAt: new Date() } });
}

/** Consome uma licença e matricula. Devolve false quando não há licença disponível. */
async function enrollWithLicense(orgId: string, companyId: string, userId: string, courseId: string, renew = false) {
  return db.$transaction(async (tx) => {
    const existing = await tx.enrollment.findUnique({ where: currentKey(userId, courseId) });
    if (existing?.status === "ACTIVE") return "already";
    const finished = !!existing && isFinished(existing);
    if (finished && !renew) return "completed";
    const course = await tx.course.findUniqueOrThrow({ where: { id: courseId }, select: { accessDays: true, status: true } });
    if (course.status === "DRAFT") return "draft";
    const [lic] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "OrgLicense" WHERE "orgId" = ${orgId} AND "courseId" = ${courseId} AND "revokedAt" IS NULL AND used < total
        AND ("expiresAt" IS NULL OR "expiresAt" > now())
      ORDER BY "expiresAt" ASC NULLS LAST, "createdAt" ASC LIMIT 1 FOR UPDATE`;
    if (!lic) return "no_license";
    await tx.orgLicense.update({ where: { id: lic.id }, data: { used: { increment: 1 } } });
    const expiresAt = course.accessDays ? new Date(Date.now() + course.accessDays * 86_400_000) : null;
    const data = { status: "ACTIVE" as const, source: "CORPORATE" as const, licenseId: lic.id, expiresAt, cancelledAt: null };
    if (finished) await openNewEdition(tx, existing, { source: "CORPORATE", licenseId: lic.id, expiresAt });
    else if (existing) await tx.enrollment.update({ where: { id: existing.id }, data });
    else await tx.enrollment.create({ data: { ...data, companyId, userId, courseId } });
    return "enrolled";
  });
}

/**
 * Aplica a matriz ao colaborador: matricula nos treinamentos exigidos que estão
 * pendentes ou vencidos, consumindo licenças da empresa. Sem licença, o treinamento fica pendente.
 */
export async function applyMatrix(employeeId: string) {
  const [row] = await complianceRows([employeeId]);
  const enrolled: string[] = [], missingLicense: string[] = [], needsRecycle: string[] = [], drafts: string[] = [];
  if (!row || row.employee.status !== "ACTIVE") return { enrolled, missingLicense, needsRecycle, drafts };
  const e = row.employee;
  for (const it of row.items) {
    if (it.status !== "NAO_REALIZADO" && it.status !== "VENCIDO") continue;
    // Vencido e sem curso de reciclagem próprio: refaz o mesmo curso em nova edição.
    const r = await enrollWithLicense(e.orgId, e.org.companyId, e.userId, it.nextCourseId, it.status === "VENCIDO");
    if (r === "enrolled") enrolled.push(it.title);
    else if (r === "no_license") missingLicense.push(it.title);
    else if (r === "completed") needsRecycle.push(it.title);
    else if (r === "draft") drafts.push(it.title);
  }
  if (enrolled.length) {
    await sendMail({ to: e.user.email, subject: "Treinamentos obrigatórios liberados", text: `Olá, ${e.user.name.split(" ")[0]}.\n\n${e.org.name} liberou para você:\n${enrolled.map((t) => `• ${t}`).join("\n")}\n\nAcesse: ${appUrl("/meus-treinamentos")}` }).catch(() => undefined);
  }
  return { enrolled, missingLicense, needsRecycle, drafts };
}

export async function applyMatrixForOrg(ctx: AuthContext, orgId: string) {
  const s = await orgAccess(ctx, orgId);
  const emps = await db.employee.findMany({ where: { ...employeeScope(s), status: "ACTIVE", jobRoleId: { not: null } }, select: { id: true } });
  let enrolled = 0, missing = 0;
  for (const e of emps) {
    const r = await applyMatrix(e.id);
    enrolled += r.enrolled.length; missing += r.missingLicense.length;
  }
  await audit({ action: "corporate.matrix_applied", companyId: ctx.companyId, actorUserId: ctx.userId, entityType: "client_org", entityId: orgId, metadata: { enrolled, missing } });
  return { enrolled, missing };
}

/** Distribuição manual de uma licença (curso fora da matriz, por exemplo). */
export async function assignLicense(ctx: AuthContext, orgId: string, employeeId: string, courseId: string, opts: { renew?: boolean } = {}) {
  const s = await orgAccess(ctx, orgId);
  const e = await db.employee.findFirst({ where: { id: employeeId, ...employeeScope(s), status: "ACTIVE" } });
  if (!e) throw notFound("Colaborador não encontrado.");
  const r = await enrollWithLicense(orgId, s.org.companyId, e.userId, courseId, opts.renew);
  if (r === "draft") throw invalid("Este curso ainda não foi aprovado e publicado.");
  if (r === "no_license") throw invalid("Não há licença disponível deste curso.");
  if (r === "already") throw invalid("O colaborador já está matriculado neste curso.");
  if (r === "completed") throw invalid("O colaborador já concluiu este curso. Para renovar, use o curso de reciclagem ou marque a opção de nova edição.");
  await audit({ action: "corporate.license_assigned", companyId: ctx.companyId, actorUserId: ctx.userId, entityType: "employee", entityId: employeeId, metadata: { courseId, renew: !!opts.renew } });
}

// ───────────── matriz

const reqSchema = z.object({
  courseId: z.string().min(1, "Escolha o curso."),
  recycleCourseId: z.string().optional().transform((v) => v || null),
  validityMonths: z.string().trim().optional().transform((v) => (v ? Number(v) : null)).refine((v) => v === null || (Number.isInteger(v) && v >= 1 && v <= 120), "Periodicidade entre 1 e 120 meses."),
  normRef: z.string().trim().max(200).optional().transform((v) => v || null),
  notes: z.string().trim().max(1000).optional().transform((v) => v || null),
});

export async function addRequirement(ctx: AuthContext, orgId: string, jobRoleId: string, input: unknown) {
  const s = await orgAccess(ctx, orgId);
  if (!s.admin && (s.unitId || s.departmentId)) throw invalid("Seu acesso é limitado a uma unidade ou setor.");
  const jr = await db.orgJobRole.findFirst({ where: { id: jobRoleId, orgId } });
  if (!jr) throw notFound("Função não encontrada.");
  const d = reqSchema.parse(input);
  const ids = [d.courseId, d.recycleCourseId].filter(Boolean) as string[];
  const found = await db.course.count({ where: { id: { in: ids }, companyId: s.org.companyId, isTemplate: false } });
  if (found !== new Set(ids).size) throw invalid("Curso inválido.");
  if (d.recycleCourseId === d.courseId) throw invalid("O curso de reciclagem deve ser outro curso.");
  try {
    await db.jobRoleRequirement.create({ data: { ...d, jobRoleId } });
  } catch { throw invalid("Este curso já está na matriz desta função."); }
  await audit({ action: "corporate.requirement_added", companyId: ctx.companyId, actorUserId: ctx.userId, entityType: "job_role", entityId: jobRoleId, metadata: d });
}

export async function removeRequirement(ctx: AuthContext, orgId: string, requirementId: string) {
  const s = await orgAccess(ctx, orgId);
  if (!s.admin && (s.unitId || s.departmentId)) throw invalid("Seu acesso é limitado a uma unidade ou setor.");
  const r = await db.jobRoleRequirement.deleteMany({ where: { id: requirementId, jobRole: { orgId } } });
  if (!r.count) throw notFound();
  await audit({ action: "corporate.requirement_removed", companyId: ctx.companyId, actorUserId: ctx.userId, entityType: "client_org", entityId: orgId, metadata: { requirementId } });
}

/** Cursos que podem entrar na matriz ou ser comprados em lote. */
export async function corporateCourses(companyId: string) {
  return db.course.findMany({ where: { companyId, status: "PUBLISHED", isTemplate: false }, orderBy: { title: "asc" }, select: { id: true, title: true, priceCents: true, promoPriceCents: true, workloadMinutes: true, certificateValidityMonths: true } });
}
