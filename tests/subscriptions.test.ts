import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as courses from "@/server/courses";
import * as content from "@/server/content";
import * as commerce from "@/server/commerce";
import * as S from "@/server/subscriptions";
import { SimulatorProvider } from "@/lib/payments";
import { makeCompany, makeUser, uid } from "./helpers";
import type { AuthContext } from "@/lib/rbac/context";

beforeAll(() => { process.env.PAYMENT_PROVIDER = "simulador"; });
const BASE = "http://teste.local";

async function publishedCourse(manager: AuthContext, publish = true) {
  const c = await courses.createCourse(manager, { title: `Curso ${uid()}`, code: `C-${uid().toUpperCase()}`, modality: "ONLINE", level: "INICIANTE", price: "100,00" });
  const mod = await db.module.findFirstOrThrow({ where: { courseId: c!.id } });
  const l = await content.addLesson(manager, mod.id, "Aula 1");
  await content.addItem(manager, l.id, { type: "TEXT", body: "Conteúdo" });
  if (publish) await courses.setCourseStatus(manager, c!.id, "PUBLISHED");
  return c!;
}

function sim(body: object) {
  const raw = JSON.stringify({ eventId: randomUUID(), ...body });
  return commerce.handleWebhook("simulador", { url: `${BASE}/api/pagamentos/webhook/simulador`, headers: new Headers({ "x-sim-signature": SimulatorProvider.sign(raw) }), body: raw });
}
const charge = (ref: string, chargeId: string, amountCents: number, chargedAt: Date, approved = true) =>
  sim({ kind: "subscription_charge", charge: { chargeId, subscriptionRef: ref, approved, amountCents, chargedAt: chargedAt.toISOString() } });

async function setup() {
  const company = await makeCompany();
  const { ctx: admin } = await makeUser({ companyId: company.id, roleKey: "company_admin" });
  const { ctx: aluno } = await makeUser({ companyId: company.id });
  const c1 = await publishedCourse(admin);
  const c2 = await publishedCourse(admin);
  return { company, admin, aluno, c1, c2 };
}

describe("assinaturas e clube", () => {
  it("plano valida preço e cursos; só quem gerencia vendas cria", async () => {
    const { admin, aluno, c1 } = await setup();
    await expect(S.savePlan(admin, null, { name: "Plano", price: "1,00", interval: "MONTHLY" }, [c1.id])).rejects.toThrow();
    await expect(S.savePlan(admin, null, { name: "Plano", price: "49,90", interval: "MONTHLY" }, [])).rejects.toThrow(/Escolha os cursos/);
    const other = await setup();
    await expect(S.savePlan(admin, null, { name: "Plano", price: "49,90", interval: "MONTHLY" }, [other.c1.id])).rejects.toThrow(/não pertencem/);
    await expect(S.savePlan(aluno, null, { name: "Plano", price: "49,90", interval: "MONTHLY" }, [c1.id])).rejects.toThrow();
    const p = await S.savePlan(admin, null, { name: "Plano NR", price: "49,90", interval: "MONTHLY" }, [c1.id]);
    expect(p.priceCents).toBe(4990);
  });

  it("assinar → primeira cobrança libera os cursos por um mês; renovação estende; cobrança repetida não duplica", async () => {
    const { admin, aluno, c1, c2 } = await setup();
    const plan = await S.savePlan(admin, null, { name: "Plano NR", price: "49,90", interval: "MONTHLY" }, [c1.id]);
    const { subscriptionId, url } = await S.subscribe(aluno, plan.id, BASE);
    expect(url).toBe(`/checkout/simulador/assinatura/${subscriptionId}`);
    // repetir o clique reaproveita a tentativa pendente
    expect((await S.subscribe(aluno, plan.id, BASE)).subscriptionId).toBe(subscriptionId);
    const ref = (await db.subscription.findUniqueOrThrow({ where: { id: subscriptionId } })).providerRef!;

    // autorizada sem cobrança ainda não libera
    await sim({ kind: "subscription", subscription: { ref, subscriptionId, status: "ACTIVE" } });
    expect(await db.enrollment.count({ where: { userId: aluno.userId } })).toBe(0);

    const t0 = new Date();
    expect((await charge(ref, "ch-1", 4990, t0)).status).toBe(200);
    let sub = await db.subscription.findUniqueOrThrow({ where: { id: subscriptionId } });
    expect(sub.status).toBe("ACTIVE");
    const e1 = await db.enrollment.findUniqueOrThrow({ where: { userId_courseId_archiveKey: { userId: aluno.userId, courseId: c1.id, archiveKey: "" } } });
    expect(e1).toMatchObject({ source: "SUBSCRIPTION", status: "ACTIVE", subscriptionId });
    expect(e1.expiresAt!.getTime()).toBeGreaterThan(Date.now() + 30 * 86400_000);
    expect(await db.enrollment.count({ where: { userId: aluno.userId, courseId: c2.id } })).toBe(0);

    await charge(ref, "ch-1", 4990, t0); // mesma cobrança, outro aviso
    expect((await db.subscription.findUniqueOrThrow({ where: { id: subscriptionId } })).currentPeriodEnd).toEqual(sub.currentPeriodEnd);

    await charge(ref, "ch-2", 4990, new Date(t0.getTime() + 30 * 86400_000));
    const renewed = await db.subscription.findUniqueOrThrow({ where: { id: subscriptionId } });
    expect(renewed.currentPeriodEnd!.getTime()).toBeGreaterThan(sub.currentPeriodEnd!.getTime() + 27 * 86400_000);
    const e2 = await db.enrollment.findUniqueOrThrow({ where: { id: e1.id } });
    expect(e2.expiresAt!.getTime()).toBeGreaterThan(e1.expiresAt!.getTime());

    // cobrança recusada e valor menor não estendem
    sub = renewed;
    await charge(ref, "ch-3", 4990, new Date(), false);
    await charge(ref, "ch-4", 100, new Date());
    expect((await db.subscription.findUniqueOrThrow({ where: { id: subscriptionId } })).currentPeriodEnd).toEqual(sub.currentPeriodEnd);
    await expect(S.subscribe(aluno, plan.id, BASE)).rejects.toThrow(/já assina/);
  });

  it("cancelar mantém o acesso até o fim do período; aviso de autorização depois não reativa", async () => {
    const { admin, aluno, c1 } = await setup();
    const plan = await S.savePlan(admin, null, { name: "Plano", price: "29,90", interval: "MONTHLY" }, [c1.id]);
    const { subscriptionId } = await S.subscribe(aluno, plan.id, BASE);
    const ref = (await db.subscription.findUniqueOrThrow({ where: { id: subscriptionId } })).providerRef!;
    await charge(ref, "ch-1", 2990, new Date());
    await S.cancelMySubscription(aluno, subscriptionId);
    expect((await db.subscription.findUniqueOrThrow({ where: { id: subscriptionId } })).status).toBe("CANCELLED");
    const e = await db.enrollment.findUniqueOrThrow({ where: { userId_courseId_archiveKey: { userId: aluno.userId, courseId: c1.id, archiveKey: "" } } });
    expect(e.status).toBe("ACTIVE");
    expect(e.expiresAt!.getTime()).toBeGreaterThan(Date.now());
    await sim({ kind: "subscription", subscription: { ref, subscriptionId, status: "ACTIVE" } });
    expect((await db.subscription.findUniqueOrThrow({ where: { id: subscriptionId } })).status).toBe("CANCELLED");
    // outra pessoa não cancela
    const { ctx: outro } = await makeUser({ companyId: (await db.subscription.findUniqueOrThrow({ where: { id: subscriptionId } })).companyId });
    await expect(S.cancelMySubscription(outro, subscriptionId)).rejects.toThrow(/não encontrada/);
  });

  it("clube com todos os cursos inclui curso publicado depois; matrícula manual vigente não é trocada", async () => {
    const { company, admin, aluno, c1, c2 } = await setup();
    await db.enrollment.create({ data: { companyId: company.id, userId: aluno.userId, courseId: c2.id, source: "MANUAL" } });
    const plan = await S.savePlan(admin, null, { name: "Clube", price: "99,90", interval: "YEARLY", allCourses: "1" }, []);
    const { subscriptionId } = await S.subscribe(aluno, plan.id, BASE);
    const ref = (await db.subscription.findUniqueOrThrow({ where: { id: subscriptionId } })).providerRef!;
    await charge(ref, "ch-1", 9990, new Date());
    const e1 = await db.enrollment.findUniqueOrThrow({ where: { userId_courseId_archiveKey: { userId: aluno.userId, courseId: c1.id, archiveKey: "" } } });
    expect(e1.expiresAt!.getTime()).toBeGreaterThan(Date.now() + 360 * 86400_000);
    expect((await db.enrollment.findUniqueOrThrow({ where: { userId_courseId_archiveKey: { userId: aluno.userId, courseId: c2.id, archiveKey: "" } } })).source).toBe("MANUAL");

    const c3 = await publishedCourse(admin);
    expect(await db.enrollment.findUnique({ where: { userId_courseId_archiveKey: { userId: aluno.userId, courseId: c3.id, archiveKey: "" } } })).toMatchObject({ source: "SUBSCRIPTION", subscriptionId });
    expect((await S.listSubscribers(admin)).map((s) => s.id)).toContain(subscriptionId);
  });

  it("soma de meses respeita o fim do mês", () => {
    expect(S.addMonths(new Date("2027-01-31T12:00:00Z"), 1).toISOString()).toBe("2027-02-28T12:00:00.000Z");
    expect(S.addMonths(new Date("2028-01-31T12:00:00Z"), 1).toISOString()).toBe("2028-02-29T12:00:00.000Z");
    expect(S.addMonths(new Date("2027-11-30T00:00:00Z"), 3).toISOString()).toBe("2028-02-29T00:00:00.000Z");
    expect(S.addMonths(new Date("2027-03-15T08:00:00Z"), 12).toISOString()).toBe("2028-03-15T08:00:00.000Z");
  });

  it("período pago não depende da ordem em que os avisos chegam", async () => {
    const { admin, aluno, c1 } = await setup();
    const plan = await S.savePlan(admin, null, { name: "Plano", price: "29,90", interval: "MONTHLY" }, [c1.id]);
    const subA = await S.subscribe(aluno, plan.id, BASE);
    const refA = (await db.subscription.findUniqueOrThrow({ where: { id: subA.subscriptionId } })).providerRef!;
    const t0 = new Date(Date.now() - 10 * 86400_000);
    const t1 = S.addMonths(t0, 1);
    // renovação chega antes da primeira cobrança
    await charge(refA, "b-2", 2990, t1);
    await charge(refA, "b-1", 2990, t0);
    const a = await db.subscription.findUniqueOrThrow({ where: { id: subA.subscriptionId } });
    expect(a.currentPeriodEnd!.toISOString()).toBe(S.addMonths(S.addMonths(t0, 1), 1).toISOString());

    // mesma sequência na ordem certa dá o mesmo resultado
    const other = await setup();
    const plan2 = await S.savePlan(other.admin, null, { name: "Plano", price: "29,90", interval: "MONTHLY" }, [other.c1.id]);
    const subB = await S.subscribe(other.aluno, plan2.id, BASE);
    const refB = (await db.subscription.findUniqueOrThrow({ where: { id: subB.subscriptionId } })).providerRef!;
    await charge(refB, "b-1", 2990, t0);
    await charge(refB, "b-2", 2990, t1);
    expect((await db.subscription.findUniqueOrThrow({ where: { id: subB.subscriptionId } })).currentPeriodEnd).toEqual(a.currentPeriodEnd);
  });

  it("publicar um curso que já estava no plano libera para quem assina", async () => {
    const { admin, aluno, c1 } = await setup();
    const draft = await publishedCourse(admin, false);
    const plan = await S.savePlan(admin, null, { name: "Plano", price: "29,90", interval: "MONTHLY" }, [c1.id, draft.id]);
    const { subscriptionId } = await S.subscribe(aluno, plan.id, BASE);
    const ref = (await db.subscription.findUniqueOrThrow({ where: { id: subscriptionId } })).providerRef!;
    await charge(ref, "ch-1", 2990, new Date());
    expect(await db.enrollment.findUnique({ where: { userId_courseId_archiveKey: { userId: aluno.userId, courseId: draft.id, archiveKey: "" } } })).toBeNull();
    await courses.setCourseStatus(admin, draft.id, "PUBLISHED");
    expect(await db.enrollment.findUnique({ where: { userId_courseId_archiveKey: { userId: aluno.userId, courseId: draft.id, archiveKey: "" } } })).toMatchObject({ source: "SUBSCRIPTION", subscriptionId, status: "ACTIVE" });
  });

  it("matrícula de outra origem que acabaria antes da assinatura passa a valer até o fim do período", async () => {
    const { company, admin, aluno, c1 } = await setup();
    const soon = new Date(Date.now() + 5 * 86400_000);
    await db.enrollment.create({ data: { companyId: company.id, userId: aluno.userId, courseId: c1.id, source: "MANUAL", expiresAt: soon } });
    const plan = await S.savePlan(admin, null, { name: "Plano", price: "29,90", interval: "MONTHLY" }, [c1.id]);
    const { subscriptionId } = await S.subscribe(aluno, plan.id, BASE);
    const ref = (await db.subscription.findUniqueOrThrow({ where: { id: subscriptionId } })).providerRef!;
    await charge(ref, "ch-1", 2990, new Date());
    const e = await db.enrollment.findUniqueOrThrow({ where: { userId_courseId_archiveKey: { userId: aluno.userId, courseId: c1.id, archiveKey: "" } } });
    expect(e).toMatchObject({ source: "SUBSCRIPTION", subscriptionId, status: "ACTIVE" });
    expect(e.expiresAt!.getTime()).toBeGreaterThan(Date.now() + 28 * 86400_000);
  });
});
