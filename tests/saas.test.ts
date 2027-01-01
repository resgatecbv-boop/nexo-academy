import { afterEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as users from "@/server/users";
import * as courses from "@/server/courses";
import * as media from "@/server/media";
import * as branding from "@/server/branding";
import * as companies from "@/server/companies";
import * as P from "@/server/saas/plans";
import * as D from "@/server/saas/domains";
import { companyUsage } from "@/server/saas/limits";
import { resolvePublicCompany, showPlatformBrand } from "@/server/tenant";
import { applyIdentity, undoIdentity } from "@/server/apply-identity";
import { storage } from "@/lib/storage";
import { makeCompany, makeUser, role, uid } from "./helpers";
import type { AuthContext } from "@/lib/rbac/context";

const DAY = 86_400_000;
afterEach(() => { D.setTxtResolverForTests(null); delete process.env.PLATFORM_BASE_DOMAIN; });

async function owner() {
  const home = await makeCompany("Plataforma");
  return (await makeUser({ companyId: home.id, roleKey: "company_admin", platformRoleKey: "owner" })).ctx;
}

async function plan(o: AuthContext, over: Record<string, string> = {}) {
  return P.savePlan(o, null, { name: `Plano ${uid()}`, slug: `p-${uid()}`, price: "199,90", interval: "MONTHLY", trialDays: "14", maxStudents: "2", maxCourses: "1", storageMb: "1", aiTokensMonthly: "1000", ...over });
}

async function tenant(o: AuthContext, planId: string, mode: "active" | "trial" = "active") {
  const company = await makeCompany("Cliente SaaS");
  const { ctx: admin } = await makeUser({ companyId: company.id, roleKey: "company_admin" });
  await P.assignPlan(o, company.id, { planId, mode });
  return { company, admin };
}

const newCourse = (ctx: AuthContext) => courses.createCourse(ctx, { title: `Curso ${uid()}`, code: `C-${uid().toUpperCase()}`, modality: "ONLINE", level: "INICIANTE", price: "0" });

describe("planos e permissões", () => {
  it("só a plataforma cria planos, aplica planos e dá baixa em faturas", async () => {
    const o = await owner();
    const p = await plan(o);
    expect(p.priceCents).toBe(19990);
    const { company, admin } = await tenant(o, p.id);
    await expect(P.savePlan(admin, null, { name: "Grátis", slug: `g-${uid()}`, price: "0", interval: "MONTHLY" })).rejects.toThrow();
    await expect(P.assignPlan(admin, company.id, { planId: p.id, mode: "active" })).rejects.toThrow();
    await expect(P.companyBilling(admin, company.id)).rejects.toThrow();
    const inv = await db.saasInvoice.findFirstOrThrow({ where: { companyId: company.id } });
    await expect(P.markInvoicePaid(admin, inv.id, { note: "eu mesmo paguei" })).rejects.toThrow();
    expect(inv).toMatchObject({ amountCents: 19990, status: "OPEN" });
  });

  it("empresa vê só o próprio plano e as próprias faturas", async () => {
    const o = await owner();
    const p = await plan(o);
    const a = await tenant(o, p.id), b = await tenant(o, p.id);
    const view = await P.myPlan(a.admin);
    expect(view.invoices.every((i) => i.companyId === a.company.id)).toBe(true);
    expect(view.sub?.companyId).toBe(a.company.id);
    void b;
  });
});

describe("limites do plano aplicados no servidor", () => {
  it("cursos, alunos e armazenamento respeitam o plano", async () => {
    const o = await owner();
    const p = await plan(o);
    const { company, admin } = await tenant(o, p.id);
    await newCourse(admin);
    await expect(newCourse(admin)).rejects.toThrow(/Limite do plano/);
    const student = await role("student");
    await users.createUser(admin, { name: "Aluno Um", email: `a-${uid()}@teste.com.br`, roleId: student.id });
    await users.createUser(admin, { name: "Aluno Dois", email: `b-${uid()}@teste.com.br`, roleId: student.id });
    await expect(users.createUser(admin, { name: "Aluno Três", email: `c-${uid()}@teste.com.br`, roleId: student.id })).rejects.toThrow(/alunos/);
    // equipe não conta como aluno
    const teacher = await role("teacher");
    await users.createUser(admin, { name: "Professora", email: `t-${uid()}@teste.com.br`, roleId: teacher.id });
    expect((await companyUsage(company.id)).students).toBe(2);
    await expect(media.createUpload(admin, { name: "aula.pdf", size: 2 * 1024 * 1024 })).rejects.toThrow(/armazenamento/);
    await media.createUpload(admin, { name: "aula.pdf", size: 512 * 1024 });
    await expect(media.createUpload(admin, { name: "aula2.pdf", size: 600 * 1024 })).rejects.toThrow(/armazenamento/);
  });

  it("troca de plano vale na hora; assinatura cancelada bloqueia novos cadastros; uso interno não tem limite", async () => {
    const o = await owner();
    const small = await plan(o);
    const big = await plan(o, { maxCourses: "", maxStudents: "" });
    const { company, admin } = await tenant(o, small.id);
    await newCourse(admin);
    await expect(newCourse(admin)).rejects.toThrow();
    await P.requestPlanChange(admin, big.id);
    expect((await db.companySubscription.findUniqueOrThrow({ where: { companyId: company.id } })).requestedPlanId).toBe(big.id);
    await P.assignPlan(o, company.id, { planId: big.id, mode: "active" });
    const sub = await db.companySubscription.findUniqueOrThrow({ where: { companyId: company.id } });
    expect(sub).toMatchObject({ planId: big.id, requestedPlanId: null });
    await newCourse(admin);
    await P.cancelSubscription(o, company.id);
    await expect(newCourse(admin)).rejects.toThrow(/cancelada/);
    expect(await db.saasInvoice.count({ where: { companyId: company.id, status: "OPEN" } })).toBe(0);
    await P.removeSubscription(o, company.id);
    await newCourse(admin);
  });
});

describe("ciclo de faturamento", () => {
  it("gera a próxima fatura uma vez, marca atraso e renova quando paga", async () => {
    const o = await owner();
    const p = await plan(o);
    const { company } = await tenant(o, p.id);
    const first = await db.saasInvoice.findFirstOrThrow({ where: { companyId: company.id } });
    await P.markInvoicePaid(o, first.id, { note: "Pix recebido" });
    const sub = await db.companySubscription.findUniqueOrThrow({ where: { companyId: company.id } });
    const end = new Date(Date.now() + 3 * DAY);
    await db.companySubscription.update({ where: { companyId: company.id }, data: { currentPeriodEnd: end } });
    await P.billingCycle();
    await P.billingCycle();
    const next = await db.saasInvoice.findMany({ where: { companyId: company.id, periodStart: end } });
    expect(next).toHaveLength(1);
    // período termina sem pagamento → atraso
    await P.billingCycle(new Date(end.getTime() + DAY));
    expect((await db.companySubscription.findUniqueOrThrow({ where: { companyId: company.id } })).status).toBe("PAST_DUE");
    // pagamento registrado → volta a ativa com o novo período
    await P.markInvoicePaid(o, next[0].id, { note: "Boleto compensado" });
    const after = await db.companySubscription.findUniqueOrThrow({ where: { companyId: company.id } });
    void sub;
    expect(after.status).toBe("PAST_DUE"); // período da fatura ainda não começou no relógio real
    await P.billingCycle(new Date(end.getTime() + DAY));
    const renewed = await db.companySubscription.findUniqueOrThrow({ where: { companyId: company.id } });
    expect(renewed.status).toBe("ACTIVE");
    expect(renewed.currentPeriodStart.getTime()).toBe(end.getTime());
  });

  it("período de teste: fatura no fim do teste e atraso se não pago", async () => {
    const o = await owner();
    const p = await plan(o);
    const { company } = await tenant(o, p.id, "trial");
    const sub = await db.companySubscription.findUniqueOrThrow({ where: { companyId: company.id } });
    expect(sub.status).toBe("TRIAL");
    expect(await db.saasInvoice.count({ where: { companyId: company.id } })).toBe(0);
    const after = new Date(sub.trialEndsAt!.getTime() + DAY);
    const r = await P.billingCycle(after);
    expect(r.invoices).toBeGreaterThanOrEqual(1);
    expect((await db.companySubscription.findUniqueOrThrow({ where: { companyId: company.id } })).status).toBe("PAST_DUE");
  });
});

describe("domínios e endereço do ambiente", () => {
  it("domínio próprio só responde depois da verificação por DNS e não pode ser tomado por outra empresa", async () => {
    const o = await owner();
    const noDomain = await plan(o);
    const withDomain = await plan(o, { customDomain: "on", whiteLabel: "on" });
    const a = await tenant(o, noDomain.id);
    const domain = `cursos-${uid()}.exemplo.com.br`;
    await expect(D.addDomain(a.admin, { domain })).rejects.toThrow(/não inclui domínio/);
    await P.assignPlan(o, a.company.id, { planId: withDomain.id, mode: "active" });
    const d = await D.addDomain(a.admin, { domain: `https://${domain.toUpperCase()}/` });
    expect(d.domain).toBe(domain);
    expect((await resolvePublicCompany(domain))?.id).not.toBe(a.company.id);
    D.setTxtResolverForTests(async () => [["nexo-verificacao=valor-errado"]]);
    expect((await D.verifyDomain(a.admin, d.id)).ok).toBe(false);
    D.setTxtResolverForTests(async () => { throw Object.assign(new Error("x"), { code: "ENOTFOUND" }); });
    expect((await D.verifyDomain(a.admin, d.id)).error).toMatch(/não encontrado/);
    D.setTxtResolverForTests(async (name) => (name === `_nexo-verificacao.${domain}` ? [["nexo-verificacao=", d.token]] : []));
    expect((await D.verifyDomain(a.admin, d.id)).ok).toBe(true);
    expect((await resolvePublicCompany(`${domain}:443`))?.id).toBe(a.company.id);
    // outra empresa não cadastra nem verifica o domínio alheio
    const b = await tenant(o, withDomain.id);
    await expect(D.addDomain(b.admin, { domain })).rejects.toThrow(/em uso/);
    await expect(D.verifyDomain(b.admin, d.id)).rejects.toThrow(/não encontrado/);
    await expect(D.removeDomain(b.admin, d.id)).rejects.toThrow(/não encontrado/);
    // empresa suspensa deixa de responder
    await companies.setCompanyStatus(o, a.company.id, "SUSPENDED");
    expect((await resolvePublicCompany(domain))?.id).not.toBe(a.company.id);
  });

  it("subdomínio da plataforma e white-label conforme o plano", async () => {
    process.env.PLATFORM_BASE_DOMAIN = "plataforma.test";
    const o = await owner();
    const basic = await plan(o);
    const premium = await plan(o, { customDomain: "on", whiteLabel: "on" });
    const { company, admin } = await tenant(o, basic.id);
    expect((await resolvePublicCompany(`${company.slug}.plataforma.test`))?.id).toBe(company.id);
    expect((await resolvePublicCompany(`x.${company.slug}.plataforma.test`))?.id).not.toBe(company.id);
    await expect(D.addDomain(admin, { domain: `outra.plataforma.test` })).rejects.toThrow();
    const form = { displayName: "Escola", primaryColor: "#E0600A", secondaryColor: "#1F1A17", accentColor: "#F28C28", defaultTheme: "SYSTEM", hidePlatformBrand: "on" };
    await expect(branding.updateBranding(admin, form)).rejects.toThrow(/white-label/);
    expect(await showPlatformBrand(company.id)).toBe(true);
    await P.assignPlan(o, company.id, { planId: premium.id, mode: "active" });
    await branding.updateBranding(admin, form);
    expect(await showPlatformBrand(company.id)).toBe(false);
    // rebaixou o plano: a marca volta a aparecer
    await P.assignPlan(o, company.id, { planId: basic.id, mode: "active" });
    expect(await showPlatformBrand(company.id)).toBe(true);
  });
});

describe("identidade visual aprovada", () => {
  it("simula sem gravar, aplica guardando o anterior, não repete e desfaz", async () => {
    const c = await makeCompany("Identidade");
    await branding.getBranding(c.id);
    await storage.put(`companies/${c.id}/logo-1.png`, Buffer.from("antigo"));
    await db.branding.update({ where: { companyId: c.id }, data: { primaryColor: "#123456", logoKey: `companies/${c.id}/logo-1.png`, logoVersion: 1 } });
    const row = () => db.branding.findUniqueOrThrow({ where: { companyId: c.id } });

    expect((await applyIdentity(c.id, false)).map((x) => x.field)).toContain("primaryColor");
    expect((await row()).primaryColor).toBe("#123456");

    await applyIdentity(c.id, true);
    const after = await row();
    expect(after).toMatchObject({ primaryColor: "#FF8A00", salesHighlight: "#FF8A00", logoVersion: 2 });
    expect(await storage.get(branding.paperLogoKey(after.logoKey!))).not.toBeNull();
    expect(await applyIdentity(c.id, true)).toEqual([]);

    expect(await undoIdentity(c.id)).toBe(true);
    expect(await row()).toMatchObject({ primaryColor: "#123456", logoKey: `companies/${c.id}/logo-1.png` });
    expect((await storage.get((await row()).logoKey!))?.toString()).toBe("antigo");
    expect(await undoIdentity(c.id)).toBe(false);
  });
});
