import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as courses from "@/server/courses";
import * as content from "@/server/content";
import * as learning from "@/server/learning";
import * as commerce from "@/server/commerce";
import * as A from "@/server/assessments";
import * as L from "@/server/corporate/licenses";
import * as E from "@/server/corporate/employees";
import * as O from "@/server/corporate/orgs";
import { complianceRows } from "@/server/corporate/compliance";
import { currentKey } from "@/server/enrollments";
import { SimulatorProvider } from "@/lib/payments/simulator";
import { makeCompany, makeUser, uid } from "./helpers";
import type { AuthContext } from "@/lib/rbac/context";

beforeAll(() => { process.env.PAYMENT_PROVIDER = "simulador"; });

const input = (o: Record<string, string> = {}) => ({ title: `Curso ${uid()}`, code: `C-${uid().toUpperCase()}`, modality: "ONLINE", level: "INICIANTE", certificateEnabled: "on", ...o });

async function draft(owner: AuthContext, o: Record<string, string> = {}) {
  const c = (await courses.createCourse(owner, input(o)))!;
  const mod = await db.module.findFirstOrThrow({ where: { courseId: c.id } });
  const lesson = await content.addLesson(owner, mod.id, "Aula 1");
  const item = await content.addItem(owner, lesson.id, { type: "TEXT", body: "Conteúdo" });
  return { ...c, lesson, item };
}
async function published(admin: AuthContext, o: Record<string, string> = {}) {
  const c = await draft(admin, o);
  await courses.setCourseStatus(admin, c.id, "PUBLISHED");
  return c;
}
async function study(aluno: AuthContext, c: { id: string; lesson: { id: string }; item: { id: string } }) {
  await learning.openLesson(aluno, c.id, c.lesson.id);
  await db.lessonProgress.updateMany({ where: { enrollment: { userId: aluno.userId, courseId: c.id } }, data: { startedAt: new Date(Date.now() - 60_000) } });
  await learning.confirmItem(aluno, c.item.id);
}
const current = (userId: string, courseId: string) => db.enrollment.findUniqueOrThrow({ where: currentKey(userId, courseId), include: { certificate: true } });
const history = (userId: string, courseId: string) => db.enrollment.findMany({ where: { userId, courseId }, orderBy: { edition: "asc" }, include: { certificate: true } });

function pay(orderId: string, amountCents: number, status = "APPROVED") {
  const eventId = uid();
  const body = JSON.stringify({ eventId, paymentId: `sim-${orderId}`, orderId, status, method: "pix", amountCents, feeCents: 0 });
  return commerce.handleWebhook("simulador", { url: "http://teste.local/api/pagamentos/webhook/simulador", headers: new Headers({ "x-sim-signature": SimulatorProvider.sign(body) }), body });
}
async function buy(aluno: AuthContext, courseId: string) {
  await commerce.addToCart(aluno, { courseId });
  const { orderId } = await commerce.checkout(aluno, null, "http://teste.local");
  const o = await db.order.findUniqueOrThrow({ where: { id: orderId } });
  expect((await pay(orderId, o.totalCents)).status).toBe(200);
  return o;
}
async function school() {
  const co = await makeCompany();
  const { ctx: admin } = await makeUser({ companyId: co.id, roleKey: "company_admin" });
  const { ctx: prof } = await makeUser({ companyId: co.id, roleKey: "teacher" });
  const { ctx: aluno, user } = await makeUser({ companyId: co.id });
  return { co, admin, prof, aluno, user };
}

describe("preço a definir", () => {
  it("em branco não vende nem libera de graça; zero é gratuito", async () => {
    const { admin, aluno } = await school();
    const c = await published(admin);
    expect((await db.course.findUniqueOrThrow({ where: { id: c.id } })).priceCents).toBeNull();
    await expect(learning.selfEnroll(aluno, c.id)).rejects.toThrow(/não foi definido/);
    await expect(commerce.addToCart(aluno, { courseId: c.id })).rejects.toThrow(/não foi definido/);
    await courses.updateCourse(admin, c.id, input({ code: c.code, price: "0" }));
    expect((await learning.selfEnroll(aluno, c.id)).status).toBe("ACTIVE");
  });

  it("promocional sem preço é recusado, e item no carrinho fica bloqueado se o preço for apagado", async () => {
    const { admin, aluno } = await school();
    await expect(courses.createCourse(admin, input({ promoPrice: "10,00" }))).rejects.toThrow(/Informe o preço/);
    const c = await published(admin, { price: "100,00" });
    await commerce.addToCart(aluno, { courseId: c.id });
    await courses.updateCourse(admin, c.id, input({ code: c.code }));
    await expect(commerce.checkout(aluno, null, "http://teste.local")).rejects.toThrow();
  });
});

describe("frequência e prática", () => {
  it("presencial só conclui e certifica com frequência mínima e prática registradas", async () => {
    const { admin, prof, aluno, user } = await school();
    const c = await published(admin, { modality: "PRESENCIAL", minAttendance: "75", requiresPractical: "on" });
    const e = await learning.enrollByEmail(admin, c.id, user.email);
    await study(aluno, c);
    await expect(A.recordAttendance(aluno, e.id, { percent: "100" })).rejects.toThrow();
    await expect(A.recordAttendance(prof, e.id, { percent: "100" })).rejects.toThrow(/não pode registrar/);
    await expect(A.recordAttendance(admin, e.id, { percent: "" })).rejects.toThrow();
    await expect(A.recordAttendance(admin, e.id, { percent: "101" })).rejects.toThrow();
    await A.recordPractical(admin, e.id, { result: "PASSED" });
    expect((await current(aluno.userId, c.id)).certificate).toBeNull();
    await A.recordAttendance(admin, e.id, { percent: "74" });
    expect(await current(aluno.userId, c.id)).toMatchObject({ status: "ACTIVE", certificate: null });
    await A.recordAttendance(admin, e.id, { percent: "75" });
    const done = await current(aluno.userId, c.id);
    expect(done.status).toBe("COMPLETED");
    expect(done.certificate).not.toBeNull();
  });

  it("não publica presencial sem frequência mínima definida; on-line não exige", async () => {
    const { admin } = await school();
    const c = await draft(admin, { modality: "HIBRIDO" });
    await expect(courses.setCourseStatus(admin, c.id, "PUBLISHED")).rejects.toThrow(/frequência mínima/);
    await published(admin);
  });
});

describe("aprovação antes de publicar", () => {
  it("professor pede, gestor devolve ou aprova, e tudo fica na auditoria", async () => {
    const { admin, prof, user } = await school();
    const c = await draft(prof);
    await expect(courses.setCourseStatus(prof, c.id, "PUBLISHED")).rejects.toThrow(/aprovada/);
    await expect(learning.enrollByEmail(admin, c.id, user.email)).rejects.toThrow(/rascunho/);
    await courses.requestApproval(prof, c.id);
    await expect(courses.requestApproval(prof, c.id)).rejects.toThrow(/já está aguardando/);
    expect(await db.notification.count({ where: { userId: admin.userId, title: "Curso aguardando aprovação" } })).toBe(1);
    await expect(courses.returnForChanges(prof, c.id, "ajustar carga")).rejects.toThrow();
    await courses.returnForChanges(admin, c.id, "Ajustar a carga horária");
    expect(await db.course.findUniqueOrThrow({ where: { id: c.id } })).toMatchObject({ status: "DRAFT", reviewNote: "Ajustar a carga horária", reviewRequestedAt: null });
    await courses.requestApproval(prof, c.id);
    await courses.setCourseStatus(admin, c.id, "PUBLISHED");
    const row = await db.course.findUniqueOrThrow({ where: { id: c.id } });
    expect(row).toMatchObject({ status: "PUBLISHED", approvedById: admin.userId, reviewRequestedAt: null });
    expect(row.approvedAt).not.toBeNull();
    const log = await db.auditLog.findMany({ where: { entityId: c.id }, select: { action: true, metadata: true } });
    expect(log.map((l) => l.action)).toEqual(expect.arrayContaining(["course.review_requested", "course.review_returned", "course.published"]));
    expect(log.find((l) => l.action === "course.published")?.metadata).toMatchObject({ requestedById: prof.userId, selfApproved: false });
    // Critério aprovado não muda sem nova aprovação; o resto do cadastro muda.
    const same = { title: row.title, code: c.code };
    await expect(courses.updateCourse(prof, c.id, input({ ...same, requiresPractical: "on" }))).rejects.toThrow(/aprovados/);
    await courses.updateCourse(prof, c.id, input({ ...same, subtitle: "Novo subtítulo" }));
    // Cópia nasce sem aprovação, e voltar para rascunho exige aprovar de novo.
    const copy = await courses.duplicateCourse(admin, c.id);
    expect(copy).toMatchObject({ status: "DRAFT", approvedAt: null, approvedById: null });
    await courses.setCourseStatus(prof, c.id, "DRAFT");
    await expect(courses.setCourseStatus(prof, c.id, "PUBLISHED")).rejects.toThrow(/aprovada/);
    expect((await db.course.findUniqueOrThrow({ where: { id: c.id } })).approvedAt).toBeNull();
  });
});

describe("nova edição de curso concluído", () => {
  it("manual: só com a opção marcada, e preserva o histórico", async () => {
    const { admin, aluno, user } = await school();
    const c = await published(admin);
    await learning.enrollByEmail(admin, c.id, user.email);
    await study(aluno, c);
    const first = await current(aluno.userId, c.id);
    expect(first.certificate).not.toBeNull();
    await expect(learning.enrollByEmail(admin, c.id, user.email)).rejects.toThrow(/já concluiu/);
    await learning.enrollByEmail(admin, c.id, user.email, { renew: true });
    expect(await current(aluno.userId, c.id)).toMatchObject({ edition: 2, status: "ACTIVE", progressPercent: 0, certificate: null });
    await expect(learning.enrollByEmail(admin, c.id, user.email, { renew: true })).rejects.toThrow(/já está matriculada/);
    await expect(A.recordPractical(admin, first.id, { result: "PASSED" })).rejects.toThrow(/edição anterior/);
    await expect(learning.cancelEnrollment(admin, first.id)).rejects.toThrow(/edição anterior/);
    await study(aluno, c);
    const h = await history(aluno.userId, c.id);
    expect(h.map((x) => [x.edition, x.status, x.progressPercent])).toEqual([[1, "COMPLETED", 100], [2, "COMPLETED", 100]]);
    expect(h[0].certificate!.code).toBe(first.certificate!.code);
    expect(h[1].certificate!.code).not.toBe(first.certificate!.code);
    expect((await learning.myLearning(aluno)).list).toHaveLength(1);
  });

  it("aluno refaz curso gratuito; dois pedidos ao mesmo tempo abrem uma edição só", async () => {
    const { admin, aluno } = await school();
    const c = await published(admin, { price: "0" });
    await learning.selfEnroll(aluno, c.id);
    await study(aluno, c);
    await expect(learning.selfEnroll(aluno, c.id)).rejects.toThrow(/já concluiu/);
    const r = await Promise.allSettled([1, 2, 3].map(() => learning.selfEnroll(aluno, c.id, { renew: true })));
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(await history(aluno.userId, c.id)).toHaveLength(2);
  });

  it("compra: em andamento bloqueia, concluído abre nova edição, e o reembolso não apaga a anterior", async () => {
    const { admin, aluno } = await school();
    const c = await published(admin, { price: "100,00" });
    await buy(aluno, c.id);
    await expect(commerce.addToCart(aluno, { courseId: c.id })).rejects.toThrow(/já tem acesso/);
    await study(aluno, c);
    await expect(learning.selfEnroll(aluno, c.id, { renew: true })).rejects.toThrow(/pago/);
    const second = await buy(aluno, c.id);
    expect(await current(aluno.userId, c.id)).toMatchObject({ edition: 2, status: "ACTIVE", orderId: second.id });
    expect((await pay(second.id, second.totalCents, "REFUNDED")).status).toBe(200);
    const h = await history(aluno.userId, c.id);
    expect(h.map((x) => x.status)).toEqual(["COMPLETED", "CANCELLED"]);
    expect(h[0].certificate!.status).toBe("VALID");
    expect(await commerce.hasAccess(aluno.userId, c.id)).toBe(false);
  });

  it("combo com curso já concluído mantém a conclusão; assinante refaz sem nova compra", async () => {
    const { admin, aluno } = await school();
    const c = await published(admin, { price: "100,00" }), other = await published(admin, { price: "50,00" });
    await buy(aluno, c.id);
    await study(aluno, c);
    const combo = await commerce.saveCombo(admin, null, { title: `Combo ${uid()}`, price: "120,00", status: "ACTIVE" }, [c.id, other.id]);
    await commerce.addToCart(aluno, { comboId: combo.id });
    const { orderId } = await commerce.checkout(aluno, null, "http://teste.local");
    expect((await pay(orderId, 12000)).status).toBe(200);
    expect(await current(aluno.userId, c.id)).toMatchObject({ edition: 1, status: "COMPLETED" });
    expect((await current(aluno.userId, other.id)).status).toBe("ACTIVE");
    const until = new Date(Date.now() + 20 * 86_400_000);
    await db.enrollment.update({ where: currentKey(aluno.userId, c.id), data: { source: "SUBSCRIPTION", expiresAt: until } });
    await learning.selfEnroll(aluno, c.id, { renew: true });
    expect(await current(aluno.userId, c.id)).toMatchObject({ edition: 2, status: "ACTIVE", source: "SUBSCRIPTION", expiresAt: until });
  });

  it("licença: treinamento vencido sem curso de reciclagem abre nova edição e volta a ficar em dia", async () => {
    const { admin } = await school();
    const c = await published(admin, { price: "100,00" });
    const orgId = await O.saveOrg(admin, null, { name: `Cliente ${uid()}` });
    const jobRoleId = await O.saveJobRole(admin, orgId, null, { name: "Eletricista" });
    await L.addRequirement(admin, orgId, jobRoleId, { courseId: c.id, validityMonths: "12" });
    await L.grantLicenses(admin, orgId, { courseId: c.id, quantity: "3", note: "Contrato" });
    const { employee } = await E.addEmployee(admin, orgId, { name: "Ana", email: `ana-${uid()}@empresa.com.br`, unitId: "", departmentId: "", registration: uid(), jobRoleId });
    const e1 = await current(employee.userId, c.id);
    const old = new Date(Date.now() - 500 * 86_400_000);
    await db.enrollment.update({ where: { id: e1.id }, data: { status: "COMPLETED", completedAt: old, progressPercent: 100 } });
    await expect(L.assignLicense(admin, orgId, employee.id, c.id)).rejects.toThrow(/nova edição/);
    expect((await complianceRows([employee.id]))[0].items[0].status).toBe("VENCIDO");
    expect((await L.applyMatrix(employee.id)).enrolled).toHaveLength(1);
    expect((await L.applyMatrix(employee.id)).enrolled).toHaveLength(0); // não consome outra licença
    expect((await complianceRows([employee.id]))[0].items[0].status).toBe("EM_ANDAMENTO");
    const e2 = await current(employee.userId, c.id);
    expect(e2).toMatchObject({ edition: 2, source: "CORPORATE" });
    await db.enrollment.update({ where: { id: e2.id }, data: { status: "COMPLETED", completedAt: new Date(), progressPercent: 100 } });
    expect((await complianceRows([employee.id]))[0].items[0].status).toBe("EM_DIA");
    await L.assignLicense(admin, orgId, employee.id, c.id, { renew: true });
    expect(await history(employee.userId, c.id)).toHaveLength(3);
  });
});

describe("editar questão não afeta provas já iniciadas", () => {
  const q = (statement: string, correct: number) => ({ type: "SINGLE", statement, opt0: "Alfa", opt1: "Beta", opt2: "Gama", correct: String(correct) });
  async function exam(withSnapshot = true) {
    const { admin, aluno } = await school();
    const c = await published(admin, { price: "0" });
    const question = await A.createQuestion(admin, c.id, q("Enunciado original", 1));
    const x = await A.createExam(admin, c.id, { title: "Exercício", kind: "QUIZ", maxAttempts: "3", minProgressPercent: "0", showAnswers: "on", shuffle: "on" });
    await A.setExamQuestions(admin, x.id, [{ questionId: question.id, points: 2 }]);
    await A.setExamStatus(admin, x.id, "PUBLISHED");
    await learning.selfEnroll(aluno, c.id);
    const t = await A.startAttempt(aluno, x.id);
    if (!withSnapshot) await db.$executeRaw`UPDATE "ExamAttempt" SET snapshot = NULL WHERE id = ${t.id}`;
    return { admin, aluno, question, x, t };
  }

  it("corrige e mostra a versão que o aluno respondeu; a próxima tentativa usa a nova", async () => {
    const { admin, aluno, question, x, t } = await exam();
    const right = await db.questionOption.findFirstOrThrow({ where: { questionId: question.id, correct: true } });
    await A.saveAnswer(aluno, t.id, { questionId: question.id, optionIds: [right.id] });
    await A.updateQuestion(admin, question.id, q("Enunciado novo", 0));
    const open = await A.getAttempt(aluno, t.id);
    expect(open.questions[0].statement).toBe("Enunciado original");
    expect(JSON.stringify(open)).not.toMatch(/isCorrect|"correct":true/);
    await A.saveAnswer(aluno, t.id, { questionId: question.id, optionIds: [right.id] }); // continua podendo salvar
    expect((await A.submitAttempt(aluno, t.id)).score).toBe(100);
    const result = await A.getAttempt(aluno, t.id);
    expect(result.questions[0].options.find((o) => "isCorrect" in o && o.isCorrect)?.text).toBe("Beta");
    const t2 = await A.startAttempt(aluno, x.id);
    expect((await A.getAttempt(aluno, t2.id)).questions[0].statement).toBe("Enunciado novo");
  });

  it("tentativa antiga sem cópia abre sem erro depois da edição", async () => {
    const { admin, aluno, question, t } = await exam(false);
    await A.updateQuestion(admin, question.id, q("Enunciado novo", 0));
    const v = await A.getAttempt(aluno, t.id);
    expect(v.questions[0].options).toHaveLength(3);
    await A.saveAnswer(aluno, t.id, { questionId: question.id, optionIds: [v.questions[0].options[0].id] });
    await A.submitAttempt(aluno, t.id);
  });
});
