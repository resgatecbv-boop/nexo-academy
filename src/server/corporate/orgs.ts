import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { conflict, forbidden, invalid, notFound } from "@/lib/errors";
import { isValidCnpj, onlyDigits } from "@/lib/format";
import { assertCan, can, type AuthContext } from "@/lib/rbac/context";

/**
 * Acesso ao portal de uma empresa cliente.
 * - corporate.admin (equipe da escola): todas as empresas clientes, sem restrição.
 * - corporate.manage: só as empresas em que a pessoa é responsável; unidade/setor do
 *   responsável limitam os colaboradores visíveis.
 */
export type OrgScope = { org: Prisma.ClientOrgGetPayload<object>; admin: boolean; unitId: string | null; departmentId: string | null };

export async function orgAccess(ctx: AuthContext, orgId: string): Promise<OrgScope> {
  if (!ctx.companyId) throw forbidden("Selecione uma empresa.");
  const org = await db.clientOrg.findFirst({ where: { id: orgId, companyId: ctx.companyId } });
  if (!org) throw notFound("Empresa cliente não encontrada.");
  if (can(ctx, "corporate.admin")) return { org, admin: true, unitId: null, departmentId: null };
  if (!can(ctx, "corporate.manage")) throw forbidden();
  const m = await db.orgManager.findUnique({ where: { orgId_userId: { orgId, userId: ctx.userId } } });
  if (!m || org.status !== "ACTIVE") throw notFound("Empresa cliente não encontrada.");
  return { org, admin: false, unitId: m.unitId, departmentId: m.departmentId };
}

/** Filtro de colaboradores conforme o escopo do responsável. */
export function employeeScope(s: OrgScope): Prisma.EmployeeWhereInput {
  return { orgId: s.org.id, ...(s.unitId ? { unitId: s.unitId } : {}), ...(s.departmentId ? { departmentId: s.departmentId } : {}) };
}

/** Responsável com escopo total da empresa (sem limite de unidade/setor) pode mudar estrutura e matriz. */
export function assertOrgWide(s: OrgScope) {
  if (!s.admin && (s.unitId || s.departmentId)) throw forbidden("Seu acesso é limitado a uma unidade ou setor.");
}

export async function myOrgs(ctx: AuthContext) {
  if (!ctx.companyId) return [];
  if (can(ctx, "corporate.admin")) {
    return db.clientOrg.findMany({ where: { companyId: ctx.companyId }, orderBy: { name: "asc" }, include: { _count: { select: { employees: { where: { status: "ACTIVE" } } } } } });
  }
  if (!can(ctx, "corporate.manage")) return [];
  return db.clientOrg.findMany({ where: { companyId: ctx.companyId, status: "ACTIVE", managers: { some: { userId: ctx.userId } } }, orderBy: { name: "asc" }, include: { _count: { select: { employees: { where: { status: "ACTIVE" } } } } } });
}

const orgSchema = z.object({
  name: z.string().trim().min(2, "Informe o nome da empresa.").max(160),
  cnpj: z.string().trim().optional().transform((v) => (v ? onlyDigits(v) : null)).refine((v) => v === null || isValidCnpj(v), "CNPJ inválido."),
  contactEmail: z.string().trim().toLowerCase().optional().transform((v) => v || null).refine((v) => v === null || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), "E-mail inválido."),
  alertDays: z.string().trim().optional().transform((v) => [...new Set((v || "90,60,30,15,7,0").split(/[,;\s]+/).filter(Boolean).map(Number))].sort((a, b) => b - a))
    .refine((a) => a.length > 0 && a.length <= 10 && a.every((n) => Number.isInteger(n) && n >= 0 && n <= 365), "Use dias entre 0 e 365, separados por vírgula."),
  warnDays: z.coerce.number().int().min(1).max(365).default(60),
});

export async function saveOrg(ctx: AuthContext, id: string | null, input: unknown) {
  const d = orgSchema.parse(input);
  if (id) {
    const s = await orgAccess(ctx, id);
    assertOrgWide(s);
    // O responsável da empresa ajusta avisos; nome e CNPJ só a escola.
    const data = s.admin ? d : { alertDays: d.alertDays, warnDays: d.warnDays, contactEmail: d.contactEmail };
    await db.clientOrg.update({ where: { id }, data });
    await audit({ action: "corporate.org_updated", companyId: ctx.companyId, actorUserId: ctx.userId, entityType: "client_org", entityId: id });
    return id;
  }
  assertCan(ctx, "corporate.admin");
  if (await db.clientOrg.findFirst({ where: { companyId: ctx.companyId!, name: d.name } })) throw conflict("Já existe uma empresa cliente com este nome.");
  const o = await db.clientOrg.create({ data: { ...d, companyId: ctx.companyId! } });
  await audit({ action: "corporate.org_created", companyId: ctx.companyId, actorUserId: ctx.userId, entityType: "client_org", entityId: o.id, metadata: { name: d.name } });
  return o.id;
}

export async function setOrgStatus(ctx: AuthContext, id: string, status: "ACTIVE" | "INACTIVE") {
  assertCan(ctx, "corporate.admin");
  const r = await db.clientOrg.updateMany({ where: { id, companyId: ctx.companyId! }, data: { status } });
  if (!r.count) throw notFound();
  await audit({ action: status === "ACTIVE" ? "corporate.org_activated" : "corporate.org_deactivated", companyId: ctx.companyId, actorUserId: ctx.userId, entityType: "client_org", entityId: id });
}

// ───────────── estrutura: unidades, setores, funções

const nameField = z.string().trim().min(2, "Informe o nome.").max(120);

export async function addUnit(ctx: AuthContext, orgId: string, input: unknown) {
  const s = await orgAccess(ctx, orgId); assertOrgWide(s);
  const d = z.object({ name: nameField, city: z.string().trim().max(80).optional().transform((v) => v || null), state: z.string().trim().toUpperCase().max(2).optional().transform((v) => v || null) }).parse(input);
  try { return await db.orgUnit.create({ data: { ...d, orgId } }); } catch { throw conflict("Já existe uma unidade com este nome."); }
}

export async function addDepartment(ctx: AuthContext, orgId: string, input: unknown) {
  const s = await orgAccess(ctx, orgId); assertOrgWide(s);
  const d = z.object({ name: nameField, unitId: z.string().optional().transform((v) => v || null) }).parse(input);
  if (d.unitId && !(await db.orgUnit.findFirst({ where: { id: d.unitId, orgId } }))) throw invalid("Unidade inválida.");
  try { return await db.orgDepartment.create({ data: { ...d, orgId } }); } catch { throw conflict("Já existe um setor com este nome."); }
}

export async function saveJobRole(ctx: AuthContext, orgId: string, id: string | null, input: unknown) {
  const s = await orgAccess(ctx, orgId); assertOrgWide(s);
  const d = z.object({ name: nameField, description: z.string().trim().max(1000).optional().transform((v) => v || null), risks: z.string().trim().max(1000).optional().transform((v) => v || null) }).parse(input);
  try {
    if (id) {
      const r = await db.orgJobRole.updateMany({ where: { id, orgId }, data: d });
      if (!r.count) throw notFound();
      return id;
    }
    return (await db.orgJobRole.create({ data: { ...d, orgId } })).id;
  } catch (e) { if (e instanceof Error && "code" in e && (e as { code: string }).code === "P2002") throw conflict("Já existe uma função com este nome."); throw e; }
}

export async function removeStructure(ctx: AuthContext, orgId: string, kind: "unit" | "department" | "jobRole", id: string) {
  const s = await orgAccess(ctx, orgId); assertOrgWide(s);
  const where = { id, orgId };
  if (kind === "unit") await db.orgUnit.deleteMany({ where });
  else if (kind === "department") await db.orgDepartment.deleteMany({ where });
  else await db.orgJobRole.deleteMany({ where });
  await audit({ action: "corporate.structure_removed", companyId: ctx.companyId, actorUserId: ctx.userId, entityType: "client_org", entityId: orgId, metadata: { kind, id } });
}

export async function orgStructure(orgId: string) {
  const [units, departments, jobRoles] = await Promise.all([
    db.orgUnit.findMany({ where: { orgId }, orderBy: { name: "asc" }, include: { _count: { select: { employees: true } } } }),
    db.orgDepartment.findMany({ where: { orgId }, orderBy: { name: "asc" }, include: { unit: { select: { name: true } }, _count: { select: { employees: true } } } }),
    db.orgJobRole.findMany({
      where: { orgId }, orderBy: { name: "asc" },
      include: { _count: { select: { employees: true } }, requirements: { orderBy: { createdAt: "asc" }, include: { course: { select: { id: true, title: true, workloadMinutes: true, modality: true, certificateValidityMonths: true, requiresPractical: true } }, recycleCourse: { select: { id: true, title: true } } } } },
    }),
  ]);
  return { units, departments, jobRoles };
}

// ───────────── responsáveis

export async function listManagers(ctx: AuthContext, orgId: string) {
  await orgAccess(ctx, orgId);
  return db.orgManager.findMany({ where: { orgId }, include: { user: { select: { id: true, name: true, email: true } }, unit: { select: { name: true } }, department: { select: { name: true } } } });
}

export async function removeManager(ctx: AuthContext, orgId: string, managerId: string) {
  const s = await orgAccess(ctx, orgId); assertOrgWide(s);
  const m = await db.orgManager.findFirst({ where: { id: managerId, orgId } });
  if (!m) throw notFound();
  if (!s.admin && m.userId === ctx.userId) throw invalid("Você não pode remover o próprio acesso.");
  await db.orgManager.delete({ where: { id: managerId } });
  await audit({ action: "corporate.manager_removed", companyId: ctx.companyId, actorUserId: ctx.userId, entityType: "client_org", entityId: orgId, metadata: { userId: m.userId } });
}
