"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { toActionState, type ActionState } from "@/lib/errors";
import { requireAuth } from "@/lib/auth/current";
import { formToObject } from "@/server/validation";
import * as O from "@/server/corporate/orgs";
import * as E from "@/server/corporate/employees";
import * as L from "@/server/corporate/licenses";
import { buyLicenses } from "@/server/commerce";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");
const portal = (orgId: string) => `/painel/corporativo/${orgId}`;

async function run(fn: () => Promise<string | void>, ...paths: string[]): Promise<ActionState> {
  try {
    const message = await fn();
    for (const p of paths) revalidatePath(p, "layout");
    return { ok: true, message: message || undefined };
  } catch (e) { return toActionState(e); }
}

const baseUrl = () => (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

const plural = (n: number, s: string, p: string) => `${n} ${n === 1 ? s : p}`;
function matrixMessage(r: { enrolled: string[]; missingLicense: string[]; needsRecycle?: string[]; drafts?: string[] }) {
  const parts: string[] = [];
  if (r.enrolled.length) parts.push(`matriculado em ${plural(r.enrolled.length, "treinamento", "treinamentos")} da matriz`);
  if (r.missingLicense.length) parts.push(`sem licença para: ${r.missingLicense.join(", ")}`);
  if (r.needsRecycle?.length) parts.push(`precisa de curso de reciclagem para: ${r.needsRecycle.join(", ")}`);
  if (r.drafts?.length) parts.push(`curso ainda não publicado: ${r.drafts.join(", ")}`);
  return parts.length ? ` (${parts.join("; ")})` : "";
}

// ───────────── empresas clientes (escola)

export async function createOrgAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let id: string;
  try { id = await O.saveOrg(await requireAuth(), null, formToObject(fd)); } catch (e) { return toActionState(e); }
  revalidatePath("/painel/empresas-clientes");
  redirect(`${portal(id)}/responsaveis`);
}

export const saveOrgAction = async (_: ActionState, fd: FormData) => run(async () => {
  await O.saveOrg(await requireAuth(), str(fd, "orgId"), formToObject(fd));
  return "Dados salvos.";
}, portal(str(fd, "orgId")), "/painel/empresas-clientes");

export const orgStatusAction = async (_: ActionState, fd: FormData) => run(async () => {
  await O.setOrgStatus(await requireAuth(), str(fd, "orgId"), str(fd, "status") === "ACTIVE" ? "ACTIVE" : "INACTIVE");
}, "/painel/empresas-clientes", portal(str(fd, "orgId")));

export const grantLicensesAction = async (_: ActionState, fd: FormData) => run(async () => {
  const l = await L.grantLicenses(await requireAuth(), str(fd, "orgId"), formToObject(fd));
  return `${plural(l.total, "licença concedida", "licenças concedidas")}.`;
}, portal(str(fd, "orgId")));

export async function buyLicensesAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let url: string;
  try { url = (await buyLicenses(await requireAuth(), str(fd, "orgId"), formToObject(fd), baseUrl())).url; } catch (e) { return toActionState(e); }
  redirect(url);
}

// ───────────── estrutura e matriz

export const addUnitAction = async (_: ActionState, fd: FormData) => run(async () => {
  await O.addUnit(await requireAuth(), str(fd, "orgId"), formToObject(fd));
  return "Unidade cadastrada.";
}, portal(str(fd, "orgId")));

export const addDepartmentAction = async (_: ActionState, fd: FormData) => run(async () => {
  await O.addDepartment(await requireAuth(), str(fd, "orgId"), formToObject(fd));
  return "Setor cadastrado.";
}, portal(str(fd, "orgId")));

export const saveJobRoleAction = async (_: ActionState, fd: FormData) => run(async () => {
  await O.saveJobRole(await requireAuth(), str(fd, "orgId"), str(fd, "id") || null, formToObject(fd));
  return str(fd, "id") ? "Função atualizada." : "Função cadastrada.";
}, portal(str(fd, "orgId")));

export const removeStructureAction = async (_: ActionState, fd: FormData) => run(async () => {
  const kind = str(fd, "kind");
  await O.removeStructure(await requireAuth(), str(fd, "orgId"), kind === "unit" ? "unit" : kind === "department" ? "department" : "jobRole", str(fd, "id"));
}, portal(str(fd, "orgId")));

export const addRequirementAction = async (_: ActionState, fd: FormData) => run(async () => {
  await L.addRequirement(await requireAuth(), str(fd, "orgId"), str(fd, "jobRoleId"), formToObject(fd));
  return "Treinamento incluído na matriz. Use “Aplicar matriz” para matricular quem já ocupa a função.";
}, portal(str(fd, "orgId")));

export const removeRequirementAction = async (_: ActionState, fd: FormData) => run(async () => {
  await L.removeRequirement(await requireAuth(), str(fd, "orgId"), str(fd, "id"));
}, portal(str(fd, "orgId")));

export const applyMatrixAction = async (_: ActionState, fd: FormData) => run(async () => {
  const r = await L.applyMatrixForOrg(await requireAuth(), str(fd, "orgId"));
  return `Matriz aplicada: ${plural(r.enrolled, "nova matrícula", "novas matrículas")}${r.missing ? `; ${plural(r.missing, "treinamento ficou", "treinamentos ficaram")} sem licença` : ""}.`;
}, portal(str(fd, "orgId")));

// ───────────── colaboradores e responsáveis

export const addEmployeeAction = async (_: ActionState, fd: FormData) => run(async () => {
  const r = await E.addEmployee(await requireAuth(), str(fd, "orgId"), formToObject(fd));
  return `Colaborador cadastrado e avisado por e-mail${matrixMessage(r)}.`;
}, portal(str(fd, "orgId")));

export const updateEmployeeAction = async (_: ActionState, fd: FormData) => run(async () => {
  const r = await E.updateEmployee(await requireAuth(), str(fd, "orgId"), str(fd, "employeeId"), formToObject(fd));
  return `Dados salvos${matrixMessage(r)}.`;
}, portal(str(fd, "orgId")));

export const employeeStatusAction = async (_: ActionState, fd: FormData) => run(async () => {
  await E.setEmployeeStatus(await requireAuth(), str(fd, "orgId"), str(fd, "employeeId"), str(fd, "status") === "ACTIVE" ? "ACTIVE" : "INACTIVE");
}, portal(str(fd, "orgId")));

export const assignLicenseAction = async (_: ActionState, fd: FormData) => run(async () => {
  await L.assignLicense(await requireAuth(), str(fd, "orgId"), str(fd, "employeeId"), str(fd, "courseId"), { renew: str(fd, "renew") === "on" });
  return "Licença distribuída e colaborador matriculado.";
}, portal(str(fd, "orgId")));

export type ImportState = (ActionState & { report?: { line: number; email: string; ok: boolean; message: string }[] }) | undefined;

export async function importEmployeesAction(_: ImportState, fd: FormData): Promise<ImportState> {
  try {
    const f = fd.get("file");
    let csv = str(fd, "csv");
    if (f instanceof File && f.size) {
      if (f.size > 512 * 1024) return { error: "Arquivo muito grande (máximo 512 KB)." };
      csv = await f.text();
    }
    const report = await E.importEmployees(await requireAuth(), str(fd, "orgId"), csv);
    revalidatePath(portal(str(fd, "orgId")), "layout");
    const ok = report.filter((r) => r.ok).length;
    return { ok: true, message: `${plural(ok, "colaborador importado", "colaboradores importados")} de ${report.length} linha(s).`, report };
  } catch (e) { return toActionState(e); }
}

export const addManagerAction = async (_: ActionState, fd: FormData) => run(async () => {
  await E.addManager(await requireAuth(), str(fd, "orgId"), formToObject(fd));
  return "Responsável adicionado e avisado por e-mail.";
}, portal(str(fd, "orgId")));

export const removeManagerAction = async (_: ActionState, fd: FormData) => run(async () => {
  await O.removeManager(await requireAuth(), str(fd, "orgId"), str(fd, "id"));
}, portal(str(fd, "orgId")));
