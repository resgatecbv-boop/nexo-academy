import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as courses from "@/server/courses";
import * as X from "@/server/external-sales";
import { makeCompany, makeUser, tokenFromMail, uid } from "./helpers";

async function setup() {
  const company = await makeCompany();
  const { ctx: admin } = await makeUser({ companyId: company.id, roleKey: "company_admin" });
  const c1 = (await courses.createCourse(admin, { title: `NR-35 ${uid()}`, code: `N-${uid().toUpperCase()}`, modality: "ONLINE", level: "INICIANTE" }))!;
  const c2 = (await courses.createCourse(admin, { title: `NR-10 ${uid()}`, code: `E-${uid().toUpperCase()}`, modality: "ONLINE", level: "INICIANTE" }))!;
  return { company, admin, c1, c2 };
}

async function urlFor(companyId: string, provider: "HOTMART" | "KIWIFY" | "EDUZZ") {
  const i = await db.externalIntegration.findUniqueOrThrow({ where: { companyId_provider: { companyId, provider } } });
  return { key: i.webhookKey, url: X.webhookUrl(provider, i.webhookKey) };
}

const hotmart = (event: string, tx: string, product: string, email: string) =>
  JSON.stringify({ id: uid(), event, version: "2.0.0", data: { product: { id: Number(product), name: "Curso" }, buyer: { email, name: "Maria Compradora" }, purchase: { transaction: tx, status: "APPROVED" } } });

describe("vendas na Hotmart, Kiwify e Eduzz", () => {
  it("lê os avisos de cada plataforma", () => {
    expect(X.normalize("HOTMART", JSON.parse(hotmart("PURCHASE_APPROVED", "HP1", "123", "A@x.com")))).toMatchObject({ kind: "approved", transactionId: "HP1", productIds: ["123"], email: "a@x.com" });
    expect(X.normalize("HOTMART", { event: "PURCHASE_REFUNDED", data: { purchase: { transaction: "HP1" }, product: { id: 1 }, buyer: {} } }).kind).toBe("revoked");
    expect(X.normalize("HOTMART", { event: "PURCHASE_BILLET_PRINTED", data: {} }).kind).toBe("ignored");
    expect(X.normalize("KIWIFY", { order_id: "k1", order_status: "paid", webhook_event_type: "order_approved", Product: { product_id: "p-9" }, Customer: { email: "b@x.com", full_name: "Bia" } })).toMatchObject({ kind: "approved", transactionId: "k1", productIds: ["p-9"], name: "Bia" });
    expect(X.normalize("KIWIFY", { order_id: "k1", order_status: "refunded", Product: { product_id: "p-9" }, Customer: {} }).kind).toBe("revoked");
    expect(X.normalize("EDUZZ", { event: "myeduzz.invoice_paid", data: { id: "e1", buyer: { email: "c@x.com" }, items: [{ productId: "10" }, { productId: "11" }, { productId: "10" }] } })).toMatchObject({ kind: "approved", productIds: ["10", "11"] });
    expect(X.normalize("EDUZZ", { event: "myeduzz.invoice_chargeback", data: { id: "e1", items: [{ productId: "10" }] } }).kind).toBe("revoked");
  });

  it("confere o token da Hotmart e as assinaturas HMAC da Kiwify (SHA-1) e da Eduzz (SHA-256)", () => {
    const body = '{"a":1}';
    const h = (o: Record<string, string>) => new Headers(o);
    expect(X.verifySignature("HOTMART", "tok123456", { url: "https://x/a", headers: h({ "x-hotmart-hottok": "tok123456" }), body })).toBe(true);
    expect(X.verifySignature("HOTMART", "tok123456", { url: "https://x/a", headers: h({ "x-hotmart-hottok": "errado" }), body })).toBe(false);
    const k = createHmac("sha1", "kiwitoken").update(body).digest("hex");
    expect(X.verifySignature("KIWIFY", "kiwitoken", { url: `https://x/a?signature=${k}`, headers: h({}), body })).toBe(true);
    expect(X.verifySignature("KIWIFY", "kiwitoken", { url: `https://x/a?signature=${k}`, headers: h({}), body: '{"a":2}' })).toBe(false);
    const e = createHmac("sha256", "eduzzsecret").update(body).digest("hex");
    expect(X.verifySignature("EDUZZ", "eduzzsecret", { url: "https://x/a", headers: h({ "x-signature": e }), body })).toBe(true);
    expect(X.verifySignature("EDUZZ", "eduzzsecret", { url: "https://x/a", headers: h({}), body })).toBe(false);
  });

  it("compra aprovada na Hotmart cria a conta, matricula e manda o convite; reembolso encerra o acesso", async () => {
    const { company, admin, c1, c2 } = await setup();
    await X.saveIntegration(admin, { provider: "HOTMART", secret: "hottok-secreto-123" });
    await X.addProductMap(admin, { provider: "HOTMART", externalProductId: "555", courseId: c1.id });
    await X.addProductMap(admin, { provider: "HOTMART", externalProductId: "555", courseId: c2.id });
    const { key, url } = await urlFor(company.id, "HOTMART");
    const email = `comprador-${uid()}@teste.com`;
    const send = (body: string, token = "hottok-secreto-123") => X.handleExternalWebhook("hotmart", key, { url, headers: new Headers({ "x-hotmart-hottok": token }), body });

    expect((await send(hotmart("PURCHASE_APPROVED", "HP-1", "555", email), "falso")).status).toBe(401);
    expect(await db.user.count({ where: { email } })).toBe(0);

    const r = await send(hotmart("PURCHASE_APPROVED", "HP-1", "555", email.toUpperCase()));
    expect(r).toMatchObject({ status: 200, message: "liberado" });
    const user = await db.user.findUniqueOrThrow({ where: { email } });
    expect(await db.membership.count({ where: { userId: user.id, companyId: company.id } })).toBe(1);
    const enr = await db.enrollment.findMany({ where: { userId: user.id }, orderBy: { courseId: "asc" } });
    expect(enr.map((e) => [e.status, e.source])).toEqual([["ACTIVE", "EXTERNAL"], ["ACTIVE", "EXTERNAL"]]);
    expect(tokenFromMail(email, "/definir-senha")).toBeTruthy();

    // repetição do mesmo aviso não duplica nada
    expect((await send(hotmart("PURCHASE_APPROVED", "HP-1", "555", email))).message).toBe("já liberado");

    expect((await send(hotmart("PURCHASE_REFUNDED", "HP-1", "555", email))).message).toBe("acesso encerrado");
    expect((await db.enrollment.findMany({ where: { userId: user.id } })).every((e) => e.status === "CANCELLED")).toBe(true);
    // aviso atrasado de aprovação não reabre
    expect((await send(hotmart("PURCHASE_APPROVED", "HP-1", "555", email))).message).toContain("reembolsada");
    expect(await db.auditLog.count({ where: { companyId: company.id, action: { startsWith: "external_sale." } } })).toBe(2);
  });

  it("reembolso não tira curso que a pessoa já tinha por outro caminho nem por outra venda", async () => {
    const { company, admin, c1, c2 } = await setup();
    await X.saveIntegration(admin, { provider: "KIWIFY", secret: "kiwi-token-123" });
    await X.addProductMap(admin, { provider: "KIWIFY", externalProductId: "combo", courseId: c1.id });
    await X.addProductMap(admin, { provider: "KIWIFY", externalProductId: "combo", courseId: c2.id });
    await X.addProductMap(admin, { provider: "KIWIFY", externalProductId: "so-nr35", courseId: c1.id });
    const { key, url } = await urlFor(company.id, "KIWIFY");
    const { user } = await makeUser({ companyId: company.id });
    await db.enrollment.create({ data: { companyId: company.id, userId: user.id, courseId: c2.id, source: "MANUAL" } });
    const send = (o: object) => { const body = JSON.stringify(o); const sig = createHmac("sha1", "kiwi-token-123").update(body).digest("hex"); return X.handleExternalWebhook("kiwify", key, { url: `${url}?signature=${sig}`, headers: new Headers(), body }); };
    const order = (id: string, product: string, status: string) => ({ order_id: id, order_status: status, Product: { product_id: product }, Customer: { email: user.email, full_name: user.name } });

    await send(order("K-1", "combo", "paid"));
    await send(order("K-2", "so-nr35", "paid"));
    await send(order("K-1", "combo", "refunded"));
    const byCourse = Object.fromEntries((await db.enrollment.findMany({ where: { userId: user.id } })).map((e) => [e.courseId, [e.status, e.source]]));
    expect(byCourse[c1.id]).toEqual(["ACTIVE", "EXTERNAL"]); // mantido pela venda K-2
    expect(byCourse[c2.id]).toEqual(["ACTIVE", "MANUAL"]); // matrícula manual intocada
  });

  it("Eduzz: assinatura no cabeçalho, produto sem vínculo é ignorado e a pausa suspende a liberação", async () => {
    const { company, admin, c1 } = await setup();
    await X.saveIntegration(admin, { provider: "EDUZZ", secret: "eduzz-secret-123" });
    await X.addProductMap(admin, { provider: "EDUZZ", externalProductId: "77", courseId: c1.id });
    const { key, url } = await urlFor(company.id, "EDUZZ");
    const email = `edu-${uid()}@teste.com`;
    const send = (o: object) => { const body = JSON.stringify(o); return X.handleExternalWebhook("eduzz", key, { url, headers: new Headers({ "x-signature": createHmac("sha256", "eduzz-secret-123").update(body).digest("hex") }), body }); };
    const paid = (id: string, ...products: string[]) => ({ event: "myeduzz.invoice_paid", data: { id, buyer: { email, name: "Edu" }, items: products.map((productId) => ({ productId })) } });

    expect((await send(paid("E-1", "77", "99"))).message).toBe("liberado; produto 99 sem curso vinculado");
    expect(await db.enrollment.count({ where: { user: { email }, courseId: c1.id, status: "ACTIVE" } })).toBe(1);

    await X.setIntegrationActive(admin, "EDUZZ", false);
    expect((await send(paid("E-2", "77"))).message).toBe("Integração pausada.");
    expect(await db.externalSale.count({ where: { companyId: company.id, transactionId: "E-2" } })).toBe(0);

    // chave errada na URL ou plataforma trocada
    expect((await X.handleExternalWebhook("hotmart", key, { url, headers: new Headers(), body: "{}" })).status).toBe(404);
    expect((await X.handleExternalWebhook("eduzz", "nao-existe", { url, headers: new Headers(), body: "{}" })).status).toBe(404);
  });

  it("segredo fica cifrado, fora das consultas comuns, e só administrador configura; curso de outra empresa é recusado", async () => {
    const { company, admin, c1 } = await setup();
    await X.saveIntegration(admin, { provider: "HOTMART", secret: "hottok-secreto-123" });
    const plain = await db.externalIntegration.findFirstOrThrow({ where: { companyId: company.id } });
    expect("secret" in plain).toBe(false);
    const raw = await db.externalIntegration.findFirstOrThrow({ where: { companyId: company.id }, select: { secret: true } });
    expect(raw.secret).not.toContain("hottok");

    const { ctx: aluno } = await makeUser({ companyId: company.id });
    await expect(X.saveIntegration(aluno, { provider: "HOTMART", secret: "outro-token-123" })).rejects.toThrow();
    await expect(X.listIntegrations(aluno)).rejects.toThrow();

    const other = await setup();
    await expect(X.addProductMap(admin, { provider: "HOTMART", externalProductId: "1", courseId: other.c1.id })).rejects.toThrow("Curso não encontrado");
    await X.addProductMap(admin, { provider: "HOTMART", externalProductId: "1", courseId: c1.id });
    const list = await X.listIntegrations(admin);
    expect(list.integrations.find((i) => i.provider === "HOTMART")).toMatchObject({ connected: true, active: true, products: [{ externalProductId: "1" }] });
    expect(list.integrations.find((i) => i.provider === "KIWIFY")?.connected).toBe(false);
  });

  it("avisos simultâneos da mesma compra liberam uma vez; reembolso vale mesmo sem vínculo; nova compra renova acesso vencido", async () => {
    const { company, admin, c1 } = await setup();
    await X.saveIntegration(admin, { provider: "HOTMART", secret: "hottok-secreto-123" });
    await X.addProductMap(admin, { provider: "HOTMART", externalProductId: "900", courseId: c1.id });
    const { key, url } = await urlFor(company.id, "HOTMART");
    const email = `paralelo-${uid()}@teste.com`;
    const send = (body: string) => X.handleExternalWebhook("hotmart", key, { url, headers: new Headers({ "x-hotmart-hottok": "hottok-secreto-123" }), body });

    const results = await Promise.all([1, 2, 3].map(() => send(hotmart("PURCHASE_APPROVED", "HP-PAR", "900", email))));
    expect(results.map((r) => r.message).sort()).toEqual(["já liberado", "já liberado", "liberado"]);
    expect((await db.externalSale.findFirstOrThrow({ where: { companyId: company.id, transactionId: "HP-PAR" } })).status).toBe("APPROVED");

    // a escola remove o vínculo; o reembolso ainda encerra o acesso registrado
    const map = await db.externalProductMap.findFirstOrThrow({ where: { externalProductId: "900", integration: { companyId: company.id } } });
    await X.removeProductMap(admin, map.id);
    expect((await send(hotmart("PURCHASE_REFUNDED", "HP-PAR", "900", email))).message).toBe("acesso encerrado");
    const user = await db.user.findUniqueOrThrow({ where: { email } });
    expect((await db.enrollment.findUniqueOrThrow({ where: { userId_courseId_archiveKey: { userId: user.id, courseId: c1.id, archiveKey: "" } } })).status).toBe("CANCELLED");

    // acesso vencido (ainda marcado como ativo) é renovado por uma nova compra
    await X.addProductMap(admin, { provider: "HOTMART", externalProductId: "900", courseId: c1.id });
    await db.course.update({ where: { id: c1.id }, data: { accessDays: 30 } });
    await db.enrollment.update({ where: { userId_courseId_archiveKey: { userId: user.id, courseId: c1.id, archiveKey: "" } }, data: { status: "ACTIVE", expiresAt: new Date(Date.now() - 86400_000) } });
    expect((await send(hotmart("PURCHASE_APPROVED", "HP-NOVA", "900", email))).message).toBe("liberado");
    const e = await db.enrollment.findUniqueOrThrow({ where: { userId_courseId_archiveKey: { userId: user.id, courseId: c1.id, archiveKey: "" } } });
    expect(e.status).toBe("ACTIVE");
    expect(e.expiresAt!.getTime()).toBeGreaterThan(Date.now() + 29 * 86400_000);
    expect((await db.externalSale.findFirstOrThrow({ where: { companyId: company.id, transactionId: "HP-NOVA" } })).courseIds).toEqual([c1.id]);

    // curso concluído: com acesso em dia nada recomeça; depois de vencido, a nova compra abre outra edição
    await db.enrollment.update({ where: { id: e.id }, data: { status: "COMPLETED", completedAt: new Date(), progressPercent: 100 } });
    await send(hotmart("PURCHASE_APPROVED", "HP-MES2", "900", email));
    expect(await db.enrollment.findUniqueOrThrow({ where: { id: e.id } })).toMatchObject({ status: "COMPLETED", archiveKey: "" });
    await db.enrollment.update({ where: { id: e.id }, data: { expiresAt: new Date(Date.now() - 86400_000) } });
    await send(hotmart("PURCHASE_APPROVED", "HP-REFAZ", "900", email));
    expect(await db.enrollment.findUniqueOrThrow({ where: { userId_courseId_archiveKey: { userId: user.id, courseId: c1.id, archiveKey: "" } } })).toMatchObject({ edition: 2, status: "ACTIVE", progressPercent: 0 });
    expect(await db.enrollment.findUniqueOrThrow({ where: { id: e.id } })).toMatchObject({ status: "COMPLETED", progressPercent: 100 });
  });
});
