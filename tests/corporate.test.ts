import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { testOutbox } from "@/lib/mail";
import { SimulatorProvider } from "@/lib/payments";
import * as courses from "@/server/courses";
import * as content from "@/server/content";
import * as commerce from "@/server/commerce";
import * as O from "@/server/corporate/orgs";
import * as E from "@/server/corporate/employees";
import * as L from "@/server/corporate/licenses";
import * as C from "@/server/corporate/compliance";
import { makeCompany, makeUser, uid } from "./helpers";
import type { AuthContext } from "@/lib/rbac/context";

beforeAll(() => { process.env.PAYMENT_PROVIDER = "simulador"; });

const DAY = 86_400_000;
const monthsAgo = (m: number, plusDays = 0) => { const d = new Date(); d.setUTCMonth(d.getUTCMonth() - m); return new Date(d.getTime() + plusDays * DAY); };

function simWebhook(orderId: string, amountCents: number, status = "APPROVED") {
  const eventId = uid();
  const body = JSON.stringify({ eventId, paymentId: `sim-${eventId}`, orderId, status, method: "pix", amountCents, feeCents: 0 });
  return commerce.handleWebhook("simulador", { url: "http://teste.local/api/pagamentos/webhook/simulador", headers: new Headers({ "x-sim-signature": SimulatorProvider.sign(body) }), body });
}

async function paidCourse(admin: AuthContext, title: string, opts: { practical?: boolean } = {}) {
  const c = await courses.createCourse(admin, { title: `${title} ${uid()}`, code: `C-${uid().toUpperCase()}`, modality: "ONLINE", level: "INICIANTE", price: "100,00" });
  const mod = await db.module.findFirstOrThrow({ where: { courseId: c!.id } });
  const l = await content.addLesson(admin, mod.id, "Aula 1");
  await content.addItem(admin, l.id, { type: "TEXT", body: "Conteúdo" });
  await courses.setCourseStatus(admin, c!.id, "PUBLISHED");
  if (opts.practical) await db.course.update({ where: { id: c!.id }, data: { requiresPractical: true } });
  return db.course.findUniqueOrThrow({ where: { id: c!.id } });
}

async function setup() {
  const company = await makeCompany();
  const { ctx: admin } = await makeUser({ companyId: company.id, roleKey: "company_admin" });
  const nr10 = await paidCourse(admin, "NR-10 Básico");
  const recycle = await paidCourse(admin, "NR-10 Reciclagem");
  const orgId = await O.saveOrg(admin, null, { name: `Metalúrgica ${uid()}`, cnpj: "", contactEmail: "", alertDays: "90, 60, 30, 15, 7, 0", warnDays: "60" });
  const matriz = await O.addUnit(admin, orgId, { name: "Matriz" });
  const filial = await O.addUnit(admin, orgId, { name: "Filial" });
  const jobRoleId = await O.saveJobRole(admin, orgId, null, { name: "Eletricista" });
  await L.addRequirement(admin, orgId, jobRoleId, { courseId: nr10.id, recycleCourseId: recycle.id, validityMonths: "24", normRef: "NR-10, item 10.8.8" });
  await L.grantLicenses(admin, orgId, { courseId: nr10.id, quantity: "2", note: "Contrato de teste" });
  return { company, admin, nr10, recycle, orgId, matriz, filial, jobRoleId };
}

const emp = (name: string, unitId: string, jobRoleId = "") => ({ name, email: `c-${uid()}@empresa.com.br`, registration: uid(), unitId, departmentId: "", jobRoleId });

describe("situação de um treinamento da matriz", () => {
  const now = new Date("2026-12-06T12:00:00Z");
  const req = { id: "r", courseId: "A", recycleCourseId: "B", validityMonths: 24, normRef: "NR-10", course: { title: "NR-10" } };
  const cert = (courseId: string, completedAt: Date, expiresAt: Date | null = null) => ({ courseId, completedAt, expiresAt, status: "VALID", code: "X" });
  const enr = (courseId: string, status: string, progressPercent = 10, practical = false, passed = false) => ({ id: uid(), courseId, status, completedAt: status === "COMPLETED" ? now : null, progressPercent, course: { requiresPractical: practical }, practicals: passed ? [{ result: "PASSED" }] : [] });

  it("não realizado, em andamento e aguardando prática", () => {
    expect(C.evaluate(req, [], [], now, 60).status).toBe("NAO_REALIZADO");
    expect(C.evaluate(req, [enr("A", "ACTIVE")], [], now, 60).status).toBe("EM_ANDAMENTO");
    expect(C.evaluate(req, [enr("A", "ACTIVE", 100, true)], [], now, 60).status).toBe("AGUARDANDO_PRATICA");
  });

  it("periodicidade da matriz prevalece sobre a validade do certificado", () => {
    const done = new Date("2025-06-01T12:00:00Z");
    const r = C.evaluate(req, [], [cert("A", done, new Date("2030-01-01"))], now, 60);
    expect(r.expiresAt?.toISOString().slice(0, 10)).toBe("2027-06-01");
    expect(r.status).toBe("EM_DIA");
    // sem periodicidade na matriz, vale a do certificado
    expect(C.evaluate({ ...req, validityMonths: null }, [], [cert("A", done, new Date("2030-01-01"))], now, 60).expiresAt?.getUTCFullYear()).toBe(2030);
  });

  it("próximo do vencimento, vencido e renovação pela reciclagem", () => {
    expect(C.evaluate(req, [], [cert("A", new Date("2025-01-01T12:00:00Z"))], now, 60).status).toBe("PROXIMO");
    const old = C.evaluate(req, [], [cert("A", new Date("2024-01-01T12:00:00Z"))], now, 60);
    expect(old.status).toBe("VENCIDO");
    expect(old.nextCourseId).toBe("B");
    // vencido mas já cursando a reciclagem
    expect(C.evaluate(req, [enr("B", "ACTIVE")], [cert("A", new Date("2024-01-01T12:00:00Z"))], now, 60).status).toBe("EM_ANDAMENTO");
    // reciclagem concluída renova
    expect(C.evaluate(req, [], [cert("A", new Date("2024-01-01T12:00:00Z")), cert("B", new Date("2026-11-01T12:00:00Z"))], now, 60).status).toBe("EM_DIA");
    // certificado revogado não conta
    expect(C.evaluate(req, [], [{ ...cert("A", new Date("2026-11-01T12:00:00Z")), status: "REVOKED" }], now, 60).status).toBe("NAO_REALIZADO");
  });
});

describe("colaboradores, matriz e licenças", () => {
  it("cadastro confere a matriz, consome licença e informa falta de licença", async () => {
    const s = await setup();
    const a = await E.addEmployee(s.admin, s.orgId, emp("Ana Souza", s.matriz.id, s.jobRoleId));
    expect(a.enrolled).toHaveLength(1);
    const enr = await db.enrollment.findUniqueOrThrow({ where: { userId_courseId_archiveKey: { userId: a.employee.userId, courseId: s.nr10.id, archiveKey: "" } } });
    expect(enr.source).toBe("CORPORATE");
    expect(enr.licenseId).not.toBeNull();
    await E.addEmployee(s.admin, s.orgId, emp("Bruno Lima", s.matriz.id, s.jobRoleId));
    const c = await E.addEmployee(s.admin, s.orgId, emp("Carla Dias", s.filial.id, s.jobRoleId));
    expect(c.enrolled).toHaveLength(0);
    expect(c.missingLicense).toHaveLength(1);
    const bal = await L.licenseBalance(s.orgId);
    expect(bal[0]).toMatchObject({ total: 2, used: 2 });
    // convite por e-mail para criar a senha
    expect(testOutbox.some((m) => m.subject.startsWith("Convite: treinamentos de"))).toBe(true);
    // novo lote: aplicar a matriz matricula quem ficou sem licença
    await L.grantLicenses(s.admin, s.orgId, { courseId: s.nr10.id, quantity: "1", note: "Aditivo" });
    expect((await L.applyMatrixForOrg(s.admin, s.orgId)).enrolled).toBe(1);
    const panel = await C.orgCompliance(s.admin, s.orgId);
    expect(panel.count.EM_ANDAMENTO).toBe(3);
    expect(panel.percent).toBe(0);
  });

  it("concessão de licenças exige permissão da escola", async () => {
    const s = await setup();
    const { ctx: gestor, user } = await makeUser({ companyId: s.company.id, roleKey: "business_manager" });
    await E.addManager(s.admin, s.orgId, { name: user.name, email: user.email });
    await expect(L.grantLicenses(gestor, s.orgId, { courseId: s.nr10.id, quantity: "100", note: "eu mesmo" })).rejects.toThrow();
  });

  it("importação por planilha devolve relatório por linha", async () => {
    const s = await setup();
    const csv = [
      "nome;email;matrícula;unidade;setor;função",
      `Diego Alves;d-${uid()}@empresa.com.br;10;Matriz;;Eletricista`,
      `Elisa Rocha;e-${uid()}@empresa.com.br;11;Unidade Inexistente;;`,
      `;sem-nome@empresa.com.br;12;;;`,
    ].join("\n");
    const r = await E.importEmployees(s.admin, s.orgId, csv);
    expect(r.map((x) => x.ok)).toEqual([true, false, false]);
    expect(r[1].message).toMatch(/Unidade/);
    expect(r[0].line).toBe(2);
  });
});

describe("escopo dos responsáveis (permissões no servidor)", () => {
  it("responsável limitado à unidade só vê e cadastra na própria unidade e não altera a matriz", async () => {
    const s = await setup();
    await E.addEmployee(s.admin, s.orgId, emp("Na Matriz", s.matriz.id, s.jobRoleId));
    await E.addEmployee(s.admin, s.orgId, emp("Na Filial", s.filial.id));
    const { ctx: gf, user } = await makeUser({ companyId: s.company.id, roleKey: "business_manager" });
    await E.addManager(s.admin, s.orgId, { name: user.name, email: user.email, unitId: s.filial.id });
    const list = await E.listEmployees(gf, s.orgId);
    expect(list.map((e) => e.user.name)).toEqual(["Na Filial"]);
    await expect(E.addEmployee(gf, s.orgId, emp("Outro", s.matriz.id))).rejects.toThrow(/sua unidade/);
    await expect(L.addRequirement(gf, s.orgId, s.jobRoleId, { courseId: s.recycle.id })).rejects.toThrow();
    await expect(O.addUnit(gf, s.orgId, { name: "Nova" })).rejects.toThrow();
    const other = list[0].id;
    const matrizEmp = await db.employee.findFirstOrThrow({ where: { orgId: s.orgId, unitId: s.matriz.id } });
    await expect(E.setEmployeeStatus(gf, s.orgId, matrizEmp.id, "INACTIVE")).rejects.toThrow();
    await E.setEmployeeStatus(gf, s.orgId, other, "INACTIVE");
    const csv = await C.complianceCsv(gf, s.orgId);
    expect(csv).not.toContain("Na Matriz");
  });

  it("gestor empresarial não acessa outra empresa cliente nem sem ser nomeado", async () => {
    const a = await setup();
    const otherOrg = await O.saveOrg(a.admin, null, { name: `Outra ${uid()}` });
    const { ctx: g, user } = await makeUser({ companyId: a.company.id, roleKey: "business_manager" });
    await expect(O.orgAccess(g, a.orgId)).rejects.toThrow(/não encontrada/);
    await E.addManager(a.admin, a.orgId, { name: user.name, email: user.email });
    expect((await O.orgAccess(g, a.orgId)).admin).toBe(false);
    await expect(O.orgAccess(g, otherOrg)).rejects.toThrow(/não encontrada/);
    expect((await O.myOrgs(g)).map((o) => o.id)).toEqual([a.orgId]);
    // empresa desativada some para o responsável
    await O.setOrgStatus(a.admin, a.orgId, "INACTIVE");
    await expect(O.orgAccess(g, a.orgId)).rejects.toThrow();
    // escola de outro tenant não enxerga
    const b = await setup();
    await expect(O.orgAccess(b.admin, a.orgId)).rejects.toThrow(/não encontrada/);
    // colaborador comum não acessa o portal
    const { ctx: aluno } = await makeUser({ companyId: a.company.id, roleKey: "employee" });
    await expect(O.orgAccess(aluno, otherOrg)).rejects.toThrow();
  });
});

describe("compra de licenças em lote", () => {
  it("pagamento confirmado gera licenças; reembolso revoga e cancela matrículas em andamento", async () => {
    const s = await setup();
    const { ctx: gestor, user } = await makeUser({ companyId: s.company.id, roleKey: "business_manager" });
    await E.addManager(s.admin, s.orgId, { name: user.name, email: user.email });
    const { orderId } = await commerce.buyLicenses(gestor, s.orgId, { courseId: s.recycle.id, quantity: "3" }, "http://teste.local");
    const o = await db.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
    expect(o.totalCents).toBe(30000);
    expect(o.clientOrgId).toBe(s.orgId);
    expect(o.items[0].quantity).toBe(3);
    expect((await simWebhook(orderId, o.totalCents)).status).toBe(200);
    expect((await simWebhook(orderId, o.totalCents)).status).toBe(200); // reentrega: sem lote duplicado
    const lots = await db.orgLicense.findMany({ where: { orderId } });
    expect(lots).toHaveLength(1);
    expect(lots[0].total).toBe(3);
    // o comprador não é matriculado
    expect(await db.enrollment.count({ where: { userId: gestor.userId, courseId: s.recycle.id } })).toBe(0);
    const e = await E.addEmployee(gestor, s.orgId, emp("Fábio", s.matriz.id));
    await L.assignLicense(gestor, s.orgId, e.employee.id, s.recycle.id);
    expect((await simWebhook(orderId, o.totalCents, "REFUNDED")).status).toBe(200);
    expect((await db.orgLicense.findFirstOrThrow({ where: { orderId } })).revokedAt).not.toBeNull();
    const enr = await db.enrollment.findUniqueOrThrow({ where: { userId_courseId_archiveKey: { userId: e.employee.userId, courseId: s.recycle.id, archiveKey: "" } } });
    expect(enr.status).toBe("CANCELLED");
    expect((await L.licenseBalance(s.orgId)).find((b) => b.courseId === s.recycle.id)).toBeUndefined();
  });

  it("responsável limitado não compra; quantidade é validada", async () => {
    const s = await setup();
    const { ctx: g, user } = await makeUser({ companyId: s.company.id, roleKey: "business_manager" });
    await E.addManager(s.admin, s.orgId, { name: user.name, email: user.email, unitId: s.filial.id });
    await expect(commerce.buyLicenses(g, s.orgId, { courseId: s.nr10.id, quantity: "5" }, "http://teste.local")).rejects.toThrow();
    await expect(commerce.buyLicenses(s.admin, s.orgId, { courseId: s.nr10.id, quantity: "0" }, "http://teste.local")).rejects.toThrow();
  });
});

describe("avisos de vencimento", () => {
  it("envia um aviso por marco ao colaborador e aos responsáveis, sem repetir", async () => {
    const s = await setup();
    const { user: gu } = await makeUser({ companyId: s.company.id, roleKey: "business_manager" });
    await E.addManager(s.admin, s.orgId, { name: gu.name, email: gu.email });
    const e = await E.addEmployee(s.admin, s.orgId, emp("Gabriel", s.matriz.id, s.jobRoleId));
    const enr = await db.enrollment.findUniqueOrThrow({ where: { userId_courseId_archiveKey: { userId: e.employee.userId, courseId: s.nr10.id, archiveKey: "" } } });
    const completedAt = monthsAgo(24, 10); // vence em ~10 dias pela periodicidade de 24 meses
    await db.enrollment.update({ where: { id: enr.id }, data: { status: "COMPLETED", completedAt, progressPercent: 100 } });
    await db.certificate.create({ data: { code: `T${uid()}`, companyId: s.company.id, userId: e.employee.userId, courseId: s.nr10.id, enrollmentId: enr.id, studentName: "Gabriel", courseTitle: s.nr10.title, workloadMinutes: 60, modality: "ONLINE", companyName: "Escola", completedAt } });
    const [row] = await C.complianceRows([e.employee.id]);
    expect(row.items[0].status).toBe("PROXIMO");
    const before = testOutbox.length;
    await C.sendComplianceAlerts();
    const sent = testOutbox.slice(before).filter((m) => m.subject.includes(s.nr10.title));
    const empEmail = (await db.user.findUniqueOrThrow({ where: { id: e.employee.userId } })).email;
    expect(sent.map((m) => m.to).sort()).toEqual([empEmail, gu.email].sort());
    expect(await db.complianceAlert.findFirst({ where: { employeeId: e.employee.id, key: { endsWith: ":15" } } })).not.toBeNull();
    const again = testOutbox.length;
    await C.sendComplianceAlerts();
    expect(testOutbox.slice(again).filter((m) => m.subject.includes(s.nr10.title))).toHaveLength(0);
  });

  it("colaborador vê os próprios treinamentos obrigatórios", async () => {
    const s = await setup();
    const { ctx: c, user } = await makeUser({ companyId: s.company.id, roleKey: "employee" });
    await E.addEmployee(s.admin, s.orgId, { name: user.name, email: user.email, registration: "", unitId: s.matriz.id, departmentId: "", jobRoleId: s.jobRoleId });
    const rows = await C.myMandatoryTrainings(c);
    expect(rows).toHaveLength(1);
    expect(rows[0].items[0]).toMatchObject({ status: "EM_ANDAMENTO", normRef: "NR-10, item 10.8.8" });
  });
});

describe("perfil de quem é cadastrado", () => {
  it("aluno cadastrado como colaborador passa a ver os treinamentos obrigatórios; perfis maiores não mudam", async () => {
    const s = await setup();
    const { user: aluno } = await makeUser({ companyId: s.company.id, roleKey: "student" });
    const { user: prof } = await makeUser({ companyId: s.company.id, roleKey: "teacher" });
    await E.addEmployee(s.admin, s.orgId, { name: aluno.name, email: aluno.email, registration: "", unitId: "", departmentId: "", jobRoleId: "" });
    await E.addEmployee(s.admin, s.orgId, { name: prof.name, email: prof.email, registration: "", unitId: "", departmentId: "", jobRoleId: "" });
    const roleOf = async (userId: string) => (await db.membership.findFirstOrThrow({ where: { userId, companyId: s.company.id }, include: { role: true } })).role.key;
    expect(await roleOf(aluno.id)).toBe("employee");
    expect(await roleOf(prof.id)).toBe("teacher");
  });
});
