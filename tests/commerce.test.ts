import { createHmac } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as courses from "@/server/courses";
import * as content from "@/server/content";
import * as commerce from "@/server/commerce";
import { SimulatorProvider } from "@/lib/payments";
import { MercadoPagoProvider } from "@/lib/payments/mercadopago";
import { makeCompany, makeUser, uid } from "./helpers";
import type { AuthContext } from "@/lib/rbac/context";

beforeAll(() => { process.env.PAYMENT_PROVIDER = "simulador"; });

const BASE = "http://teste.local";

async function paidCourse(manager: AuthContext, price = "100,00") {
  const c = await courses.createCourse(manager, { title: `Curso ${uid()}`, code: `C-${uid().toUpperCase()}`, modality: "ONLINE", level: "INICIANTE", price });
  const mod = await db.module.findFirstOrThrow({ where: { courseId: c!.id } });
  const l = await content.addLesson(manager, mod.id, "Aula 1");
  await content.addItem(manager, l.id, { type: "TEXT", body: "Conteúdo" });
  await courses.setCourseStatus(manager, c!.id, "PUBLISHED");
  return c!;
}

function simWebhook(orderId: string, amountCents: number, status = "APPROVED", eventId = uid(), sign = true) {
  const body = JSON.stringify({ eventId, paymentId: `sim-${eventId}`, orderId, status, method: "pix", amountCents });
  const headers = new Headers(sign ? { "x-sim-signature": SimulatorProvider.sign(body) } : {});
  return commerce.handleWebhook("simulador", { url: `${BASE}/api/pagamentos/webhook/simulador`, headers, body });
}

async function setup() {
  const company = await makeCompany();
  const { ctx: admin } = await makeUser({ companyId: company.id, roleKey: "company_admin" });
  const { ctx: aluno } = await makeUser({ companyId: company.id });
  const course = await paidCourse(admin);
  return { company, admin, aluno, course };
}

describe("carrinho e checkout", () => {
  it("compra com cupom: pedido pendente → webhook aprovado → matrícula; reentrega não duplica", async () => {
    const { admin, aluno, course } = await setup();
    await commerce.createCoupon(admin, { code: "DEZ", type: "PERCENT", value: "10" });
    await commerce.addToCart(aluno, { courseId: course.id });
    const view = await commerce.cartView(aluno, "dez");
    expect(view.total).toBe(9000);
    const { orderId, url } = await commerce.checkout(aluno, "DEZ", BASE);
    expect(url).toBe(`/checkout/simulador/${orderId}`);
    expect(await commerce.cartCount(aluno)).toBe(0);
    let o = await db.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(o.status).toBe("PENDING");
    expect(o.totalCents).toBe(9000);

    const ev = uid();
    expect((await simWebhook(orderId, 9000, "APPROVED", ev)).status).toBe(200);
    expect((await simWebhook(orderId, 9000, "APPROVED", ev)).message).toMatch(/Já processado/);
    expect((await simWebhook(orderId, 9000, "APPROVED")).status).toBe(200); // outro evento, mesmo estado
    o = await db.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(o.status).toBe("PAID");
    const e = await db.enrollment.findUniqueOrThrow({ where: { userId_courseId_archiveKey: { userId: aluno.userId, courseId: course.id, archiveKey: "" } } });
    expect(e.status).toBe("ACTIVE");
    expect(e.source).toBe("PURCHASE");
    expect((await db.coupon.findFirstOrThrow({ where: { code: "DEZ", companyId: course.companyId } })).usedCount).toBe(1);
    await expect(commerce.addToCart(aluno, { courseId: course.id })).rejects.toThrow(/já tem acesso/);
  });

  it("webhook sem assinatura válida é recusado e não altera o pedido", async () => {
    const { aluno, course } = await setup();
    await commerce.addToCart(aluno, { courseId: course.id });
    const { orderId } = await commerce.checkout(aluno, null, BASE);
    expect((await simWebhook(orderId, 10000, "APPROVED", uid(), false)).status).toBe(401);
    const body = JSON.stringify({ eventId: uid(), paymentId: "x", orderId, status: "APPROVED", method: "pix", amountCents: 10000 });
    const forged = await commerce.handleWebhook("simulador", { url: BASE, headers: new Headers({ "x-sim-signature": "0".repeat(64) }), body });
    expect(forged.status).toBe(401);
    expect((await db.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe("PENDING");
  });

  it("valor pago menor que o total não libera o curso", async () => {
    const { aluno, course } = await setup();
    await commerce.addToCart(aluno, { courseId: course.id });
    const { orderId } = await commerce.checkout(aluno, null, BASE);
    await simWebhook(orderId, 100);
    expect((await db.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe("PENDING");
    expect(await commerce.hasAccess(aluno.userId, course.id)).toBe(false);
  });

  it("reembolso encerra o acesso; recusado não libera", async () => {
    const { admin, aluno, course } = await setup();
    await commerce.addToCart(aluno, { courseId: course.id });
    const { orderId } = await commerce.checkout(aluno, null, BASE);
    await simWebhook(orderId, 10000, "REJECTED");
    expect((await db.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe("FAILED");
    await simWebhook(orderId, 10000, "APPROVED");
    expect(await commerce.hasAccess(aluno.userId, course.id)).toBe(true);
    await expect(commerce.refundOrder(aluno, orderId)).rejects.toThrow();
    await commerce.refundOrder(admin, orderId);
    expect((await db.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe("REFUNDED");
    expect(await commerce.hasAccess(aluno.userId, course.id)).toBe(false);
    await expect(commerce.refundOrder(admin, orderId)).rejects.toThrow(/pagos/);
  });

  it("cupom de 100% conclui sem cobrança", async () => {
    const { admin, aluno, course } = await setup();
    await commerce.createCoupon(admin, { code: "CORTESIA", type: "PERCENT", value: "100", maxUses: "1" });
    await commerce.addToCart(aluno, { courseId: course.id });
    const { orderId } = await commerce.checkout(aluno, "CORTESIA", BASE);
    const o = await db.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(o.status).toBe("PAID");
    expect(o.provider).toBe("free");
    expect(await commerce.hasAccess(aluno.userId, course.id)).toBe(true);
    const { ctx: outro } = await makeUser({ companyId: course.companyId });
    await commerce.addToCart(outro, { courseId: course.id });
    await expect(commerce.checkout(outro, "CORTESIA", BASE)).rejects.toThrow(/limite de usos/);
  });

  it("regras de cupom: validade e valor mínimo", async () => {
    const { admin, aluno, course } = await setup();
    await commerce.createCoupon(admin, { code: "VENCIDO", type: "FIXED", value: "10", validUntil: "2020-01-01T00:00" });
    await commerce.createCoupon(admin, { code: "MIN500", type: "FIXED", value: "10", minSubtotal: "500" });
    await commerce.addToCart(aluno, { courseId: course.id });
    expect((await commerce.cartView(aluno, "VENCIDO")).couponError).toMatch(/expirou/);
    expect((await commerce.cartView(aluno, "MIN500")).couponError).toMatch(/mínimo/);
    expect((await commerce.cartView(aluno, "NAOEXISTE")).couponError).toMatch(/inválido/);
    await expect(commerce.createCoupon(admin, { code: "VENCIDO", type: "FIXED", value: "5" })).rejects.toThrow(/Já existe/);
    await expect(commerce.createCoupon(aluno, { code: "HACK", type: "PERCENT", value: "100" })).rejects.toThrow();
  });

  it("combo libera todos os cursos; curso gratuito e de outra empresa não entram no carrinho", async () => {
    const { admin, aluno, course } = await setup();
    const c2 = await paidCourse(admin, "80,00");
    const combo = await commerce.saveCombo(admin, null, { title: "Combo teste", price: "150,00", status: "ACTIVE" }, [course.id, c2.id]);
    await commerce.addToCart(aluno, { comboId: combo.id });
    const { orderId } = await commerce.checkout(aluno, null, BASE);
    await simWebhook(orderId, 15000);
    expect(await commerce.hasAccess(aluno.userId, course.id)).toBe(true);
    expect(await commerce.hasAccess(aluno.userId, c2.id)).toBe(true);

    const free = await paidCourse(admin, "0");
    await expect(commerce.addToCart(aluno, { courseId: free.id })).rejects.toThrow(/gratuito/);
    const other = await makeCompany();
    const { ctx: adminB } = await makeUser({ companyId: other.id, roleKey: "company_admin" });
    const cB = await paidCourse(adminB);
    await expect(commerce.addToCart(aluno, { courseId: cB.id })).rejects.toThrow(/indisponível/);
  });

  it("sem provedor configurado o checkout pago é bloqueado", async () => {
    const { aluno, course } = await setup();
    await commerce.addToCart(aluno, { courseId: course.id });
    process.env.PAYMENT_PROVIDER = "";
    try {
      await expect(commerce.checkout(aluno, null, BASE)).rejects.toThrow(/não estão configurados/);
    } finally { process.env.PAYMENT_PROVIDER = "simulador"; }
  });
});

describe("visibilidade das vendas", () => {
  it("financeiro vê só a própria empresa; professor só pedidos dos seus cursos; aluno não vê", async () => {
    const { company, aluno, course } = await setup();
    const { ctx: fin } = await makeUser({ companyId: company.id, roleKey: "finance_manager" });
    const { ctx: prof } = await makeUser({ companyId: company.id, roleKey: "teacher" });
    const other = await makeCompany();
    const { ctx: finB } = await makeUser({ companyId: other.id, roleKey: "finance_manager" });
    await commerce.addToCart(aluno, { courseId: course.id });
    const { orderId } = await commerce.checkout(aluno, null, BASE);
    expect((await commerce.listOrders(fin)).rows.some((o) => o.id === orderId)).toBe(true);
    expect((await commerce.listOrders(finB)).rows.some((o) => o.id === orderId)).toBe(false);
    await expect(commerce.getOrderAdmin(finB, orderId)).rejects.toThrow(/não encontrado/);
    expect((await commerce.listOrders(prof)).rows.some((o) => o.id === orderId)).toBe(false);
    await expect(commerce.listOrders(aluno)).rejects.toThrow();
    await expect(commerce.getMyOrder(prof, orderId)).rejects.toThrow();
  });
});

describe("unidades", () => {
  it("desconto distribuído soma exatamente", () => {
    for (const [prices, d] of [[[10000, 8000, 333], 1999], [[1, 1, 1], 2], [[5000], 5000], [[100, 200], 0]] as const) {
      const a = commerce.allocateDiscount([...prices], d);
      expect(a.reduce((s, v) => s + v, 0)).toBe(d);
      a.forEach((v, i) => expect(v).toBeLessThanOrEqual(prices[i]));
    }
  });

  it("assinatura do webhook do Mercado Pago", async () => {
    const secret = "segredo-de-teste";
    const mp = new MercadoPagoProvider("TEST-token", secret, "sandbox");
    const ts = String(Date.now());
    const manifest = `id:123456;request-id:req-1;ts:${ts};`;
    const v1 = createHmac("sha256", secret).update(manifest).digest("hex");
    const ok = await mp.parseWebhook({ url: "https://x.com/api/pagamentos/webhook/mercadopago?data.id=123456&type=payment", headers: new Headers({ "x-signature": `ts=${ts},v1=${v1}`, "x-request-id": "req-1" }), body: "{}" });
    expect(ok).toMatchObject({ ok: true, paymentId: "123456" });
    const bad = await mp.parseWebhook({ url: "https://x.com/w?data.id=999&type=payment", headers: new Headers({ "x-signature": `ts=${ts},v1=${v1}`, "x-request-id": "req-1" }), body: "{}" });
    expect(bad.ok).toBe(false);
    const noSecret = new MercadoPagoProvider("TEST-token", undefined, "sandbox");
    expect((await noSecret.parseWebhook({ url: "https://x.com/w?data.id=1", headers: new Headers(), body: "" })).ok).toBe(false);
    expect(mp.testMode).toBe(true);
  });
});
