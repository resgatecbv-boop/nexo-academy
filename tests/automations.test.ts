import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { testOutbox } from "@/lib/mail";
import * as courses from "@/server/courses";
import * as A from "@/server/automations";
import { makeCompany, makeUser, uid } from "./helpers";

beforeAll(() => { process.env.APP_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString("base64"); });

const H = 3600_000;
const mailsTo = (email: string) => testOutbox.filter((m) => m.to === email);

async function setup() {
  const company = await makeCompany("Escola Teste");
  const { ctx: admin } = await makeUser({ companyId: company.id, roleKey: "company_admin" });
  const { user, ctx: aluno } = await makeUser({ companyId: company.id });
  const c = await courses.createCourse(admin, { title: `NR-35 ${uid()}`, code: `C-${uid().toUpperCase()}`, modality: "ONLINE", level: "INICIANTE", price: "100,00" });
  return { company, admin, user, aluno, course: c! };
}

const base = { sendEmail: "1", sendNotification: "1", subject: "Olá {nome}", message: "Seu curso {curso} está em {link} — {escola}" };

async function order(companyId: string, userId: string, courseId: string, title: string, status: "PAID" | "PENDING", at: Date) {
  return db.order.create({
    data: {
      companyId, userId, status, subtotalCents: 10000, totalCents: 10000, provider: "simulador", buyerName: "Comprador", buyerEmail: "c@teste.com.br", createdAt: at, paidAt: status === "PAID" ? at : null,
      items: { create: { courseId, title, unitCents: 10000, courseIds: [courseId] } },
    },
  });
}

describe("automações", () => {
  it("só quem tem permissão cria; valida canal e dias", async () => {
    const { admin, aluno } = await setup();
    await expect(A.saveRule(aluno, null, { ...base, name: "Boas-vindas", trigger: "ORDER_PAID" })).rejects.toThrow();
    await expect(A.saveRule(admin, null, { ...base, name: "Boas-vindas", trigger: "ORDER_PAID", sendEmail: "", sendNotification: "" })).rejects.toThrow(/e-mail, aviso/);
    await expect(A.saveRule(admin, null, { ...base, name: "Parado", trigger: "INACTIVE" })).rejects.toThrow(/dias/);
  });

  it("compra aprovada: respeita espera, curso e envia uma vez com descadastro", async () => {
    const { company, admin, user, course } = await setup();
    const rule = await A.saveRule(admin, null, { ...base, name: "Boas-vindas", trigger: "ORDER_PAID", delayHours: "2", courseId: course.id });
    const now = new Date();
    await order(company.id, user.id, course.id, course.title, "PAID", new Date(now.getTime() + 1000)); // depois da criação da regra
    expect(await A.runAutomations(new Date(now.getTime() + H), company.id)).toBe(0); // ainda na espera
    expect(await A.runAutomations(new Date(now.getTime() + 3 * H), company.id)).toBe(1);
    expect(await A.runAutomations(new Date(now.getTime() + 4 * H), company.id)).toBe(0); // não repete
    const m = mailsTo(user.email).at(-1)!;
    expect(m.subject).toBe(`Olá ${user.name.split(" ")[0]}`);
    expect(m.text).toContain(course.title);
    expect(m.text).toContain("Escola Teste");
    expect(m.text).toMatch(/\/descadastrar\?c=/);
    const n = await db.notification.findFirst({ where: { userId: user.id, kind: "automation" } });
    expect(n?.url).toMatch(/^\/pedidos\//);
    expect(await db.automationRun.count({ where: { ruleId: rule.id } })).toBe(1);
  });

  it("pedido não pago: lembra uma vez; quem comprou depois não recebe; fatos antigos não contam", async () => {
    const { company, admin, user, course } = await setup();
    const { user: u2 } = await makeUser({ companyId: company.id });
    const { user: u3 } = await makeUser({ companyId: company.id });
    await order(company.id, u3.id, course.id, course.title, "PENDING", new Date(Date.now() - 48 * H)); // antes da regra
    await A.saveRule(admin, null, { ...base, name: "Recuperar", trigger: "ORDER_PENDING", delayHours: "1" });
    const t = new Date(Date.now() + 1000);
    await order(company.id, user.id, course.id, course.title, "PENDING", t);
    await order(company.id, u2.id, course.id, course.title, "PENDING", t);
    await order(company.id, u2.id, course.id, course.title, "PAID", new Date(t.getTime() + 60_000));
    expect(await A.runAutomations(new Date(t.getTime() + 2 * H), company.id)).toBe(1);
    expect(mailsTo(user.email)).toHaveLength(1);
    expect(mailsTo(u2.email)).toHaveLength(0);
    expect(mailsTo(u3.email)).toHaveLength(0);
  });

  it("aluno parado: avisa depois de X dias, de novo só se voltar e parar outra vez; descadastro bloqueia", async () => {
    const { company, admin, user, course } = await setup();
    const e = await db.enrollment.create({ data: { companyId: company.id, userId: user.id, courseId: course.id, source: "MANUAL", lastAccessAt: new Date(Date.now() - 10 * 86400_000) } });
    await A.saveRule(admin, null, { ...base, name: "Parado", trigger: "INACTIVE", inactiveDays: "7", sendNotification: "" });
    expect(await A.runAutomations(new Date(), company.id)).toBe(1);
    expect(await A.runAutomations(new Date(), company.id)).toBe(0);
    await db.enrollment.update({ where: { id: e.id }, data: { lastAccessAt: new Date(Date.now() - 8 * 86400_000) } });
    expect(await A.runAutomations(new Date(), company.id)).toBe(1);

    const link = mailsTo(user.email).at(-1)!.text.match(/\/descadastrar\?c=([^&]+)&u=([^&]+)&s=(\S+)/)!;
    await expect(A.optOut(decodeURIComponent(link[1]), decodeURIComponent(link[2]), "assinatura-falsa")).rejects.toThrow(/inválido/);
    await A.optOut(decodeURIComponent(link[1]), decodeURIComponent(link[2]), link[3]);
    await db.enrollment.update({ where: { id: e.id }, data: { lastAccessAt: new Date(Date.now() - 9 * 86400_000) } });
    expect(await A.runAutomations(new Date(), company.id)).toBe(0);
  });

  it("pausar e religar não dispara o que aconteceu enquanto estava pausada", async () => {
    const { company, admin, user, course } = await setup();
    const rule = await A.saveRule(admin, null, { ...base, name: "Matrícula", trigger: "ENROLLED" });
    await A.setRuleActive(admin, rule.id, false);
    await db.enrollment.create({ data: { companyId: company.id, userId: user.id, courseId: course.id, source: "MANUAL", enrolledAt: new Date(Date.now() + 500) } });
    await new Promise((r) => setTimeout(r, 600));
    await A.setRuleActive(admin, rule.id, true);
    expect(await A.runAutomations(new Date(Date.now() + 1000), company.id)).toBe(0);
    expect((await A.listRules(admin))[0].active).toBe(true);
  });

  it("rematrícula conta como nova matrícula; links usam o endereço da própria escola", async () => {
    const { company, admin, user, course } = await setup();
    await db.company.update({ where: { id: company.id }, data: { customDomain: `escola-${uid()}.com.br` } });
    await A.saveRule(admin, null, { ...base, name: "Matrícula", trigger: "ENROLLED", sendNotification: "" });
    const e = await db.enrollment.create({ data: { companyId: company.id, userId: user.id, courseId: course.id, source: "MANUAL", enrolledAt: new Date(Date.now() + 1000) } });
    expect(await A.runAutomations(new Date(Date.now() + 5000), company.id)).toBe(1);
    const domain = (await db.company.findUniqueOrThrow({ where: { id: company.id } })).customDomain!;
    const m = mailsTo(user.email).at(-1)!;
    expect(m.text).toContain(`://${domain}/aprender/${course.id}`);
    expect(m.text).toContain(`://${domain}/descadastrar?`);
    // cancelada e reaberta depois: mesma matrícula, novo acontecimento
    await db.enrollment.update({ where: { id: e.id }, data: { status: "ACTIVE", enrolledAt: new Date(Date.now() + 10_000) } });
    expect(await A.runAutomations(new Date(Date.now() + 20_000), company.id)).toBe(1);
    expect(await A.runAutomations(new Date(Date.now() + 30_000), company.id)).toBe(0);
  });

  it("modelo troca as variáveis conhecidas", () => {
    expect(A.render("Oi {nome}, {Curso} em {link} ({escola}) {outra}", { nome: "Ana", curso: "NR-10", link: "https://x/y", escola: "Escola" })).toBe("Oi Ana, NR-10 em https://x/y (Escola) {outra}");
  });
});
