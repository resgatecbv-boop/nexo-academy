import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { conflict, invalid, notFound } from "@/lib/errors";
import type { AuthContext } from "@/lib/rbac/context";
import { issueToken } from "@/lib/auth/tokens";
import { appUrl, sendMail } from "@/lib/mail";
import { emailSchema, nameSchema } from "@/server/validation";
import { assertOrgWide, employeeScope, orgAccess, type OrgScope } from "./orgs";
import { applyMatrix } from "./licenses";
import { assertLimit } from "@/server/saas/limits";

/**
 * Garante a conta e o vínculo com a escola. Contas novas recebem convite para criar a senha.
 * Vínculos já existentes não perdem permissões; aluno passa a colaborador quando é cadastrado
 * por uma empresa cliente, e aluno/colaborador passa a gestor empresarial quando é nomeado responsável.
 */
async function ensureMember(companyId: string, orgName: string, d: { name: string; email: string }, roleKey: "employee" | "business_manager") {
  const role = await db.role.findFirstOrThrow({ where: { companyId: null, key: roleKey } });
  const company = await db.company.findUniqueOrThrow({ where: { id: companyId }, select: { name: true } });
  let user = await db.user.findUnique({ where: { email: d.email }, include: { memberships: { where: { companyId }, include: { role: true } } } });
  const isNew = !user;
  // Confere o limite de alunos do plano antes de criar a conta (e de novo, com trava, ao criar o vínculo).
  if (roleKey === "employee" && !user?.memberships[0]) await assertLimit(companyId, "students", 1);
  if (!user) user = await db.user.create({ data: { name: d.name, email: d.email, status: "PENDING" }, include: { memberships: { where: { companyId }, include: { role: true } } } });
  const m = user.memberships[0];
  if (!m) {
    await db.$transaction(async (tx) => {
      if (roleKey === "employee") await assertLimit(companyId, "students", 1, tx);
      await tx.membership.create({ data: { userId: user.id, companyId, roleId: role.id } });
    });
  }
  // Promoções só para perfis que são subconjunto do novo (aluno ⊂ colaborador ⊂ gestor empresarial).
  else if ((roleKey === "business_manager" && (m.role.key === "student" || m.role.key === "employee")) || (roleKey === "employee" && m.role.key === "student")) await db.membership.update({ where: { id: m.id }, data: { roleId: role.id } });
  const what = roleKey === "business_manager" ? `responsável pelos treinamentos de ${orgName}` : `colaborador(a) de ${orgName}`;
  if (isNew || !user.passwordHash) {
    const token = await issueToken(user.id, "INVITE");
    await sendMail({ to: user.email, subject: `Convite: treinamentos de ${orgName}`, text: `Olá, ${d.name.split(" ")[0]}.\n\nVocê foi cadastrado(a) em ${company.name} como ${what}.\nCrie sua senha em:\n${appUrl(`/definir-senha/${token}`)}\n\nO link vale por 7 dias.` });
  } else {
    await sendMail({ to: user.email, subject: `Acesso aos treinamentos de ${orgName}`, text: `Olá, ${user.name.split(" ")[0]}.\n\nVocê foi cadastrado(a) como ${what}. Entre com sua senha atual em ${appUrl("/entrar")}.` });
  }
  return user;
}

const employeeSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  registration: z.string().trim().max(40).optional().transform((v) => v || null),
  unitId: z.string().optional().transform((v) => v || null),
  departmentId: z.string().optional().transform((v) => v || null),
  jobRoleId: z.string().optional().transform((v) => v || null),
});

async function checkRefs(s: OrgScope, d: { unitId: string | null; departmentId: string | null; jobRoleId: string | null }) {
  const orgId = s.org.id;
  if (d.unitId && !(await db.orgUnit.findFirst({ where: { id: d.unitId, orgId } }))) throw invalid("Unidade inválida.");
  if (d.departmentId && !(await db.orgDepartment.findFirst({ where: { id: d.departmentId, orgId } }))) throw invalid("Setor inválido.");
  if (d.jobRoleId && !(await db.orgJobRole.findFirst({ where: { id: d.jobRoleId, orgId } }))) throw invalid("Função inválida.");
  // Responsável limitado só cadastra dentro da própria unidade/setor.
  if (s.unitId && d.unitId !== s.unitId) throw invalid("Você só pode cadastrar colaboradores da sua unidade.");
  if (s.departmentId && d.departmentId !== s.departmentId) throw invalid("Você só pode cadastrar colaboradores do seu setor.");
}

export async function addEmployee(ctx: AuthContext, orgId: string, input: unknown) {
  const s = await orgAccess(ctx, orgId);
  const d = employeeSchema.parse(input);
  await checkRefs(s, d);
  const user = await ensureMember(s.org.companyId, s.org.name, d, "employee");
  const existing = await db.employee.findUnique({ where: { orgId_userId: { orgId, userId: user.id } } });
  if (existing?.status === "ACTIVE") throw conflict("Este colaborador já está cadastrado.");
  const e = existing
    ? await db.employee.update({ where: { id: existing.id }, data: { status: "ACTIVE", registration: d.registration, unitId: d.unitId, departmentId: d.departmentId, jobRoleId: d.jobRoleId } })
    : await db.employee.create({ data: { orgId, userId: user.id, registration: d.registration, unitId: d.unitId, departmentId: d.departmentId, jobRoleId: d.jobRoleId } });
  await audit({ action: "corporate.employee_added", companyId: ctx.companyId, actorUserId: ctx.userId, entityType: "employee", entityId: e.id, metadata: { orgId } });
  const result = await applyMatrix(e.id);
  return { employee: e, ...result };
}

const updateSchema = employeeSchema.pick({ registration: true, unitId: true, departmentId: true, jobRoleId: true });

export async function updateEmployee(ctx: AuthContext, orgId: string, employeeId: string, input: unknown) {
  const s = await orgAccess(ctx, orgId);
  const e = await db.employee.findFirst({ where: { id: employeeId, ...employeeScope(s) } });
  if (!e) throw notFound("Colaborador não encontrado.");
  const d = updateSchema.parse(input);
  await checkRefs(s, d);
  await db.employee.update({ where: { id: e.id }, data: d });
  await audit({ action: "corporate.employee_updated", companyId: ctx.companyId, actorUserId: ctx.userId, entityType: "employee", entityId: e.id, metadata: { jobRoleId: d.jobRoleId } });
  return d.jobRoleId !== e.jobRoleId ? applyMatrix(e.id) : { enrolled: [], missingLicense: [] };
}

export async function setEmployeeStatus(ctx: AuthContext, orgId: string, employeeId: string, status: "ACTIVE" | "INACTIVE") {
  const s = await orgAccess(ctx, orgId);
  const r = await db.employee.updateMany({ where: { id: employeeId, ...employeeScope(s) }, data: { status } });
  if (!r.count) throw notFound();
  await audit({ action: status === "ACTIVE" ? "corporate.employee_reactivated" : "corporate.employee_deactivated", companyId: ctx.companyId, actorUserId: ctx.userId, entityType: "employee", entityId: employeeId });
}

export async function listEmployees(ctx: AuthContext, orgId: string, opts: { q?: string; status?: "ACTIVE" | "INACTIVE" } = {}) {
  const s = await orgAccess(ctx, orgId);
  return db.employee.findMany({
    where: { ...employeeScope(s), status: opts.status ?? "ACTIVE", ...(opts.q ? { OR: [{ user: { name: { contains: opts.q, mode: "insensitive" } } }, { user: { email: { contains: opts.q, mode: "insensitive" } } }, { registration: { contains: opts.q } }] } : {}) },
    orderBy: { user: { name: "asc" } },
    include: { user: { select: { id: true, name: true, email: true, status: true } }, unit: { select: { name: true } }, department: { select: { name: true } }, jobRole: { select: { name: true } } },
  });
}

export async function getEmployee(ctx: AuthContext, orgId: string, employeeId: string) {
  const s = await orgAccess(ctx, orgId);
  const e = await db.employee.findFirst({
    where: { id: employeeId, ...employeeScope(s) },
    include: { user: { select: { id: true, name: true, email: true, status: true } }, unit: { select: { name: true } }, department: { select: { name: true } }, jobRole: { select: { name: true } } },
  });
  if (!e) throw notFound("Colaborador não encontrado.");
  // Só matrículas feitas com licenças desta empresa e cursos da matriz: o restante do histórico do aluno é dele.
  const enrollments = await db.enrollment.findMany({
    where: { userId: e.userId, license: { orgId } },
    orderBy: { enrolledAt: "desc" },
    select: { id: true, status: true, edition: true, progressPercent: true, enrolledAt: true, completedAt: true, course: { select: { title: true } } },
  });
  return { e, enrollments };
}

/**
 * Importação por planilha (CSV separado por ; ou ,): nome; e-mail; matrícula; unidade; setor; função.
 * Unidade, setor e função precisam existir (pelo nome). Linhas com erro são informadas e não interrompem as demais.
 */
export async function importEmployees(ctx: AuthContext, orgId: string, csv: string) {
  const s = await orgAccess(ctx, orgId);
  const lines = csv.replace(/^﻿/, "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) throw invalid("Planilha vazia.");
  if (lines.length > 501) throw invalid("Importe no máximo 500 colaboradores por vez.");
  const sep = lines[0].includes(";") ? ";" : ",";
  const header = /nome/i.test(lines[0]) && /mail/i.test(lines[0]);
  const rows = (header ? lines.slice(1) : lines).map((l) => l.split(sep).map((c) => c.trim().replace(/^"|"$/g, "")));
  const { units, departments, jobRoles } = await (async () => ({
    units: await db.orgUnit.findMany({ where: { orgId } }), departments: await db.orgDepartment.findMany({ where: { orgId } }), jobRoles: await db.orgJobRole.findMany({ where: { orgId } }),
  }))();
  const find = <T extends { id: string; name: string }>(list: T[], name: string | undefined) => (name ? list.find((x) => x.name.localeCompare(name, "pt-BR", { sensitivity: "base" }) === 0) : undefined);
  const report: { line: number; email: string; ok: boolean; message: string }[] = [];
  for (const [i, r] of rows.entries()) {
    const [name, email, registration, unit, dept, job] = r;
    const line = i + (header ? 2 : 1);
    try {
      const u = find(units, unit), dp = find(departments, dept), jr = find(jobRoles, job);
      if (unit && !u) throw invalid(`Unidade "${unit}" não cadastrada.`);
      if (dept && !dp) throw invalid(`Setor "${dept}" não cadastrado.`);
      if (job && !jr) throw invalid(`Função "${job}" não cadastrada.`);
      const res = await addEmployee(ctx, orgId, { name, email, registration, unitId: u?.id ?? s.unitId ?? "", departmentId: dp?.id ?? s.departmentId ?? "", jobRoleId: jr?.id ?? "" });
      report.push({ line, email, ok: true, message: res.missingLicense.length ? `cadastrado; sem licença para ${res.missingLicense.length} treinamento(s)` : "cadastrado" });
    } catch (e) {
      const msg = e instanceof Error && "issues" in e ? ((e as unknown as { issues: { message: string }[] }).issues[0]?.message ?? "Dados inválidos.") : e instanceof Error ? e.message : "Erro.";
      report.push({ line, email: email ?? "", ok: false, message: msg });
    }
  }
  return report;
}

const managerSchema = z.object({
  name: nameSchema, email: emailSchema,
  unitId: z.string().optional().transform((v) => v || null),
  departmentId: z.string().optional().transform((v) => v || null),
});

export async function addManager(ctx: AuthContext, orgId: string, input: unknown) {
  const s = await orgAccess(ctx, orgId);
  assertOrgWide(s);
  const d = managerSchema.parse(input);
  if (d.unitId && !(await db.orgUnit.findFirst({ where: { id: d.unitId, orgId } }))) throw invalid("Unidade inválida.");
  if (d.departmentId && !(await db.orgDepartment.findFirst({ where: { id: d.departmentId, orgId } }))) throw invalid("Setor inválido.");
  const user = await ensureMember(s.org.companyId, s.org.name, d, "business_manager");
  if (await db.orgManager.findUnique({ where: { orgId_userId: { orgId, userId: user.id } } })) throw conflict("Esta pessoa já é responsável por esta empresa.");
  const m = await db.orgManager.create({ data: { orgId, userId: user.id, unitId: d.unitId, departmentId: d.departmentId } });
  await audit({ action: "corporate.manager_added", companyId: ctx.companyId, actorUserId: ctx.userId, entityType: "client_org", entityId: orgId, metadata: { userId: user.id, unitId: d.unitId, departmentId: d.departmentId } });
  return m;
}
