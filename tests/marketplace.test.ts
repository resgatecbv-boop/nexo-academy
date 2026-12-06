import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as courses from "@/server/courses";
import * as content from "@/server/content";
import * as commerce from "@/server/commerce";
import * as P from "@/server/marketplace/partners";
import * as Pay from "@/server/marketplace/payouts";
import * as M from "@/server/mentorship/mentors";
import { recordClick, AFF_COOKIE } from "@/server/marketplace/affiliates";
import { partnerBalance } from "@/server/marketplace/ledger";
import { splitItem } from "@/server/marketplace/split";
import { SimulatorProvider } from "@/lib/payments";
import { makeCompany, makeUser, uid } from "./helpers";
import type { AuthContext } from "@/lib/rbac/context";

beforeAll(() => { process.env.PAYMENT_PROVIDER = "simulador"; process.env.PAYOUT_PROVIDER = "simulador"; });

const CPF = ["52998224725", "11144477735", "39053344705", "16899535009", "71428793860"];

function simWebhook(orderId: string, amountCents: number, feeCents = 0, status = "APPROVED") {
  const eventId = uid();
  const body = JSON.stringify({ eventId, paymentId: `sim-${eventId}`, orderId, status, method: "pix", amountCents, feeCents });
  return commerce.handleWebhook("simulador", { url: "http://teste.local/api/pagamentos/webhook/simulador", headers: new Headers({ "x-sim-signature": SimulatorProvider.sign(body) }), body });
}

async function paidCourse(admin: AuthContext, price = "100,00") {
  const c = await courses.createCourse(admin, { title: `Curso ${uid()}`, code: `C-${uid().toUpperCase()}`, modality: "ONLINE", level: "INICIANTE", price });
  const mod = await db.module.findFirstOrThrow({ where: { courseId: c!.id } });
  const l = await content.addLesson(admin, mod.id, "Aula 1");
  await content.addItem(admin, l.id, { type: "TEXT", body: "Conteúdo" });
  await courses.setCourseStatus(admin, c!.id, "PUBLISHED");
  return db.course.findUniqueOrThrow({ where: { id: c!.id } });
}

async function setup(opts: { releaseDays?: string; feePolicy?: string; minPayout?: string } = {}) {
  const company = await makeCompany();
  const { ctx: admin } = await makeUser({ companyId: company.id, roleKey: "company_admin" });
  await P.saveSettings(admin, { platformShare: "15", feePolicy: opts.feePolicy ?? "PROPORTIONAL", releaseDays: opts.releaseDays ?? "14", affiliateCookieDays: "30", minPayout: opts.minPayout ?? "10,00", sellersEnabled: "on", affiliatesEnabled: "on" });
  const { ctx: seller } = await makeUser({ companyId: company.id, roleKey: "seller" });
  const { ctx: affiliate } = await makeUser({ companyId: company.id, roleKey: "affiliate" });
  const { ctx: aluno } = await makeUser({ companyId: company.id });
  const sp = await P.applyPartner(seller, "seller", { tradeName: "Instrutor Silva", documentType: "CPF", document: CPF[0] });
  await P.setPartnerStatus(admin, sp.id, "seller", "APPROVED");
  const ap = await P.applyPartner(affiliate, "affiliate", { tradeName: "Divulga Mais", documentType: "CPF", document: CPF[1] });
  await P.setPartnerStatus(admin, ap.id, "affiliate", "APPROVED");
  const course = await paidCourse(admin);
  await P.saveProduct(admin, course.id, { sellerId: sp.id, affiliate: "5", coproducers: [] });
  const affCode = (await db.partner.findUniqueOrThrow({ where: { id: ap.id } })).affiliateCode!;
  return { company, admin, seller, affiliate, aluno, sellerId: sp.id, affId: ap.id, affCode, course };
}

async function buy(aluno: AuthContext, courseId: string, code: string | null, feeCents = 0) {
  await commerce.addToCart(aluno, { courseId });
  const { orderId } = await commerce.checkout(aluno, null, "http://teste.local", code);
  const o = await db.order.findUniqueOrThrow({ where: { id: orderId } });
  expect((await simWebhook(orderId, o.totalCents, feeCents)).status).toBe(200);
  return orderId;
}

const byRole = async (orderId: string) => {
  const rows = await db.commission.findMany({ where: { orderId, adjustsId: null } });
  return Object.fromEntries(rows.map((r) => [r.role, r]));
};

describe("cálculo da divisão", () => {
  it("80% produtor, 15% plataforma, 5% afiliado; a soma bate com o valor líquido", () => {
    const e = splitItem({ baseCents: 10000, feeCents: 0, policy: "PROPORTIONAL", platformShareBp: 1500, seller: { partnerId: "s", shareBp: null }, coproducers: [], affiliate: { partnerId: "a", shareBp: 500 } });
    const m = Object.fromEntries(e.map((x) => [x.role, x.amountCents]));
    expect(m).toEqual({ SELLER: 8000, AFFILIATE: 500, PLATFORM: 1500 });
  });

  it("tarifas: proporcional, paga pela plataforma ou pelo vendedor", () => {
    const base = { baseCents: 9999, feeCents: 499, platformShareBp: 1500, seller: { partnerId: "s", shareBp: null }, coproducers: [{ partnerId: "c", shareBp: 3000 }], affiliate: { partnerId: "a", shareBp: 500 } };
    for (const policy of ["PROPORTIONAL", "PLATFORM", "SELLER"] as const) {
      const e = splitItem({ ...base, policy });
      expect(e.reduce((s, x) => s + x.amountCents, 0)).toBe(9999 - 499);
      expect(e.every((x) => x.amountCents >= 0)).toBe(true);
    }
    const sel = Object.fromEntries(splitItem({ ...base, policy: "SELLER" }).map((x) => [x.role, x.amountCents]));
    const plat = Object.fromEntries(splitItem({ ...base, policy: "PLATFORM" }).map((x) => [x.role, x.amountCents]));
    expect(sel.SELLER + sel.COPRODUCER).toBe(plat.SELLER + plat.COPRODUCER - 499);
    expect(plat.COPRODUCER).toBe(Math.floor((plat.SELLER + plat.COPRODUCER) * 0.3));
  });

  it("produto da escola sem afiliado: tudo para a plataforma", () => {
    const e = splitItem({ baseCents: 5000, feeCents: 0, policy: "PROPORTIONAL", platformShareBp: 1500, seller: null, coproducers: [], affiliate: null });
    expect(e).toEqual([{ role: "PLATFORM", partnerId: null, shareBp: 10000, amountCents: 5000, feeCents: 0 }]);
  });
});

describe("cadastro e permissões", () => {
  it("documento validado e cifrado; parceiro só vê o próprio extrato; aluno não acessa a administração", async () => {
    const { seller, aluno, company } = await setup();
    const p = await db.partner.findFirstOrThrow({ where: { companyId: company.id, userId: seller.userId } });
    expect(p.documentEnc).not.toContain(CPF[0]);
    expect(p.documentLast4).toBe(CPF[0].slice(-4));
    const { ctx: s2 } = await makeUser({ companyId: company.id, roleKey: "seller" });
    await expect(P.applyPartner(s2, "seller", { tradeName: "X", documentType: "CPF", document: "12345678900" })).rejects.toThrow();
    await expect(P.listPartners(seller)).rejects.toThrow();
    await expect(P.applyPartner(aluno, "seller", { tradeName: "Aluno", documentType: "CPF", document: CPF[2] })).rejects.toThrow();
    await expect(Pay.statementCsv(aluno)).rejects.toThrow();
  });

  it("vínculo de produto exige vendedor aprovado e coprodutores até 100%", async () => {
    const { admin, course, company, sellerId } = await setup();
    const { ctx: other } = await makeUser({ companyId: company.id, roleKey: "seller" });
    const op = await P.applyPartner(other, "seller", { tradeName: "Outro", documentType: "CPF", document: CPF[3] });
    await expect(P.saveProduct(admin, course.id, { sellerId: op.id })).rejects.toThrow(/aprovado/);
    await P.setPartnerStatus(admin, op.id, "seller", "APPROVED");
    await expect(P.saveProduct(admin, course.id, { sellerId, coproducers: [{ partnerId: op.id, share: "120" }] })).rejects.toThrow(/100%|inválido/);
    await expect(P.setPartnerStatus(admin, op.id, "seller", "SUSPENDED")).rejects.toThrow(/motivo/);
  });
});

describe("venda com divisão", () => {
  it("venda por afiliado: comissões registradas uma única vez e somando o valor menos tarifas", async () => {
    const { aluno, course, affCode, company, sellerId, affId } = await setup();
    const r = await recordClick(company.id, affCode, course.slug, "200.1.1.1", "Mozilla");
    expect(r.partnerCode).toBe(affCode);
    expect(r.target).toBe(`/cursos/${course.slug}`);
    expect(AFF_COOKIE).toBe("nx_aff");
    await recordClick(company.id, affCode, course.slug, "200.1.1.1", "Mozilla"); // mesmo visitante: não conta de novo
    expect(await db.affiliateClick.count({ where: { partnerId: affId } })).toBe(1);
    const orderId = await buy(aluno, course.id, affCode, 499);
    const order = await db.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(order.affiliateId).toBe(affId);
    expect(order.feeCents).toBe(499);
    const c = await byRole(orderId);
    expect(c.SELLER.partnerId).toBe(sellerId);
    const total = Object.values(c).reduce((s, x) => s + x.amountCents, 0);
    expect(total).toBe(10000 - 499);
    expect(c.AFFILIATE.amountCents).toBe(Math.floor(9501 * 0.05));
    expect(c.PLATFORM.amountCents).toBe(9501 - c.SELLER.amountCents - c.AFFILIATE.amountCents);
    // reentrega do webhook não duplica
    await simWebhook(orderId, 10000, 499);
    expect(await db.commission.count({ where: { orderId } })).toBe(3);
  });

  it("autoindicação e indicação sem clique não geram comissão", async () => {
    const { admin, affiliate, course, affCode, company } = await setup();
    const selfOrder = await buy(affiliate, course.id, affCode);
    const o1 = await db.order.findUniqueOrThrow({ where: { id: selfOrder } });
    expect(o1.affiliateId).toBeNull();
    expect(o1.affiliateNote).toBe("Indicação sem clique registrado no período");
    await recordClick(company.id, affCode, null, "10.0.0.1", "x");
    const c2 = await paidCourse(admin);
    const selfOrder2 = await buy(affiliate, c2.id, affCode);
    expect((await db.order.findUniqueOrThrow({ where: { id: selfOrder2 } })).affiliateNote).toBe("Autoindicação recusada");
    expect(await db.commission.count({ where: { orderId: selfOrder2, role: "AFFILIATE" } })).toBe(0);
    expect(await db.auditLog.count({ where: { action: "affiliate.self_referral", companyId: company.id } })).toBe(1);
  });

  it("coprodutor recebe a parte combinada; mentoria vendida pelo mentor-vendedor", async () => {
    const { admin, aluno, course, sellerId, company } = await setup();
    const { ctx: co } = await makeUser({ companyId: company.id, roleKey: "seller" });
    const cp = await P.applyPartner(co, "seller", { tradeName: "Coprodutora", documentType: "CNPJ", document: "11222333000181" });
    await P.setPartnerStatus(admin, cp.id, "seller", "APPROVED");
    await P.saveProduct(admin, course.id, { sellerId, affiliate: "", coproducers: [{ partnerId: cp.id, share: "40" }] });
    const orderId = await buy(aluno, course.id, null);
    const c = await byRole(orderId);
    expect(c.COPRODUCER.amountCents).toBe(3400);
    expect(c.SELLER.amountCents).toBe(5100);
    expect(c.PLATFORM.amountCents).toBe(1500);
    // mentoria
    const { ctx: mentor } = await makeUser({ companyId: company.id, roleKey: "mentor" });
    const mp = await M.saveMyMentorProfile(mentor, { headline: "Mentor de carreira", sessionMinutes: "60", bufferMinutes: "0", minNoticeHours: "0", cancelHours: "24" });
    await M.setMentorStatus(admin, mp.id, "ACTIVE");
    const pkg = await M.savePackage(mentor, null, { title: "Pacote 2", sessions: "2", price: "200,00" });
    const mpart = await P.applyPartner(mentor, "seller", { tradeName: "Mentor", documentType: "CPF", document: CPF[4] });
    await P.setPartnerStatus(admin, mpart.id, "seller", "APPROVED");
    await commerce.addToCart(aluno, { packageId: pkg });
    const { orderId: o2 } = await commerce.checkout(aluno, null, "http://teste.local");
    await simWebhook(o2, 20000);
    const c2 = await byRole(o2);
    expect(c2.SELLER.partnerId).toBe(mpart.id);
    expect(c2.SELLER.amountCents).toBe(17000);
  });
});

describe("repasses e estornos", () => {
  it("garantia, solicitação, transferência pelo provedor, e estorno depois do repasse vira ajuste negativo", async () => {
    const { admin, seller, aluno, course, sellerId, company } = await setup({ releaseDays: "0", minPayout: "10,00" });
    await expect(Pay.requestPayout(seller)).rejects.toThrow(/Conecte/);
    await P.connectPayoutAccount(seller);
    const orderId = await buy(aluno, course.id, null);
    const b1 = await partnerBalance(sellerId);
    expect(b1.available).toBe(8500);
    const po = await Pay.requestPayout(seller);
    expect(po.amountCents).toBe(8500);
    await expect(Pay.requestPayout(seller)).rejects.toThrow(/andamento/);
    await expect(Pay.processPayout(seller, po.id, "provider")).rejects.toThrow();
    await Pay.processPayout(admin, po.id, "provider");
    const paid = await db.payout.findUniqueOrThrow({ where: { id: po.id } });
    expect(paid.status).toBe("PAID");
    expect(paid.transferRef).toMatch(/^sim-tr-/);
    await expect(Pay.processPayout(admin, po.id, "provider")).rejects.toThrow(/já foi/);
    // reembolso depois do repasse
    await commerce.refundOrder(admin, orderId);
    const b2 = await partnerBalance(sellerId);
    expect(b2.available).toBe(-8500);
    expect(b2.paid).toBe(8500);
    await expect(Pay.requestPayout(seller)).rejects.toThrow(/saldo/);
    const platform = await db.commission.findFirstOrThrow({ where: { orderId, role: "PLATFORM" } });
    expect(platform.status).toBe("REVERSED");
    void company;
  });

  it("reembolso antes do repasse estorna; cancelamento do repasse devolve o saldo; registro manual", async () => {
    const { admin, seller, aluno, course, sellerId } = await setup({ releaseDays: "0" });
    await P.connectPayoutAccount(seller);
    const o1 = await buy(aluno, course.id, null);
    const { ctx: aluno2 } = await makeUser({ companyId: (await db.course.findUniqueOrThrow({ where: { id: course.id } })).companyId });
    await buy(aluno2, course.id, null);
    await commerce.refundOrder(admin, o1);
    expect((await db.commission.findFirstOrThrow({ where: { orderId: o1, role: "SELLER" } })).status).toBe("REVERSED");
    const po = await Pay.requestPayout(seller);
    expect(po.amountCents).toBe(8500);
    await Pay.cancelPayout(admin, po.id, "Conferência de dados");
    expect((await partnerBalance(sellerId)).available).toBe(8500);
    const po2 = await Pay.requestPayout(seller);
    await expect(Pay.processPayout(admin, po2.id, "manual", { transferRef: "" })).rejects.toThrow();
    expect((await db.payout.findUniqueOrThrow({ where: { id: po2.id } })).status).toBe("REQUESTED");
    await Pay.processPayout(admin, po2.id, "manual", { transferRef: "PIX-E2E-123456" });
    expect((await partnerBalance(sellerId)).paid).toBe(8500);
    const csv = await Pay.statementCsv(seller);
    expect(csv).toContain("PIX-E2E-123456");
    expect(csv.split("\r\n").length).toBe(1 + 2); // cabeçalho + 2 lançamentos do vendedor (o estornado continua no extrato)
    expect(csv).toContain("Estornado");
  });

  it("garantia: comissão fica retida até o prazo e o mínimo de repasse é respeitado", async () => {
    const { seller, aluno, course, sellerId, admin } = await setup({ releaseDays: "14", minPayout: "100,00" });
    await P.connectPayoutAccount(seller);
    await buy(aluno, course.id, null);
    const b = await partnerBalance(sellerId);
    expect(b.pending).toBe(8500);
    expect(b.available).toBe(0);
    await db.commission.updateMany({ where: { partnerId: sellerId }, data: { availableAt: new Date(Date.now() - 1000) } });
    expect((await partnerBalance(sellerId)).available).toBe(8500);
    await expect(Pay.requestPayout(seller)).rejects.toThrow(/mínimo/);
    void admin;
  });
});
