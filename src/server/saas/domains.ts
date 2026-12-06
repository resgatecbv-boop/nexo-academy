import { randomBytes } from "node:crypto";
import { promises as dnsp } from "node:dns";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { conflict, forbidden, invalid, notFound } from "@/lib/errors";
import { assertCan, type AuthContext } from "@/lib/rbac/context";
import { companySubscription } from "./limits";

export const VERIFY_PREFIX = "_nexo-verificacao";
export const MAX_DOMAINS = 3;

type TxtResolver = (name: string) => Promise<string[][]>;
let resolveTxt: TxtResolver = (name) => dnsp.resolveTxt(name);
/** Somente para testes automatizados (evita depender da internet). */
export function setTxtResolverForTests(fn: TxtResolver | null) { resolveTxt = fn ?? ((name) => dnsp.resolveTxt(name)); }

/** Domínio-base dos subdomínios (ex.: nexoacademy.com.br → escola.nexoacademy.com.br). */
export const baseDomain = () => (process.env.PLATFORM_BASE_DOMAIN ?? "").trim().toLowerCase().replace(/^\.+|\.+$/g, "") || null;
export const subdomainFor = (slug: string) => { const b = baseDomain(); return b ? `${slug}.${b}` : null; };

const domainSchema = z.string().trim().toLowerCase().transform((v) => v.replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/\.$/, ""))
  .refine((v) => /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(v), "Domínio inválido. Ex.: cursos.suaempresa.com.br");

async function assertDomainFeature(companyId: string) {
  const sub = await companySubscription(companyId);
  if (sub && (sub.status === "CANCELLED" || !sub.plan.customDomain)) throw forbidden(`O plano ${sub.plan.name} não inclui domínio próprio. Peça a troca de plano em "Meu plano".`);
}

export async function listDomains(ctx: AuthContext) {
  assertCan(ctx, "company.settings");
  const companyId = ctx.companyId!;
  const [domains, company, sub] = await Promise.all([
    db.companyDomain.findMany({ where: { companyId }, orderBy: { createdAt: "asc" } }),
    db.company.findUniqueOrThrow({ where: { id: companyId }, select: { slug: true, customDomain: true } }),
    companySubscription(companyId),
  ]);
  return { domains, primary: company.customDomain, subdomain: subdomainFor(company.slug), allowed: !sub || (sub.status !== "CANCELLED" && sub.plan.customDomain) };
}

export async function addDomain(ctx: AuthContext, input: unknown) {
  assertCan(ctx, "company.settings");
  const companyId = ctx.companyId!;
  await assertDomainFeature(companyId);
  const domain = domainSchema.parse((input as { domain?: string })?.domain ?? "");
  const base = baseDomain();
  if (base && (domain === base || domain.endsWith(`.${base}`))) throw invalid("Este endereço pertence à plataforma. Use o subdomínio já disponível.");
  if (await db.companyDomain.count({ where: { companyId } }) >= MAX_DOMAINS) throw invalid(`Cadastre no máximo ${MAX_DOMAINS} domínios.`);
  const taken = await db.company.findFirst({ where: { customDomain: domain, id: { not: companyId } } });
  if (taken) throw conflict("Este domínio já está em uso.");
  try {
    const d = await db.companyDomain.create({ data: { companyId, domain, token: randomBytes(16).toString("hex") } });
    await audit({ action: "domain.added", companyId, actorUserId: ctx.userId, entityType: "domain", entityId: d.id, metadata: { domain } });
    return d;
  } catch { throw conflict("Este domínio já está cadastrado."); }
}

/** Confere o registro TXT no DNS público. Só domínios verificados passam a abrir o ambiente da empresa. */
export async function verifyDomain(ctx: AuthContext, id: string) {
  assertCan(ctx, "company.settings");
  const companyId = ctx.companyId!;
  await assertDomainFeature(companyId);
  const d = await db.companyDomain.findFirst({ where: { id, companyId } });
  if (!d) throw notFound("Domínio não encontrado.");
  const name = `${VERIFY_PREFIX}.${d.domain}`;
  const expected = `nexo-verificacao=${d.token}`;
  let records: string[] = [];
  let error: string | null = null;
  try {
    records = (await resolveTxt(name)).map((r) => r.join(""));
  } catch (e) {
    const code = (e as { code?: string }).code;
    error = code === "ENOTFOUND" || code === "ENODATA" ? `Registro TXT não encontrado em ${name}. A propagação do DNS pode levar algumas horas.` : "Não foi possível consultar o DNS agora. Tente novamente em instantes.";
  }
  const ok = !error && records.some((r) => r.trim() === expected);
  if (!ok && !error) error = `O registro TXT em ${name} não tem o valor esperado.`;
  await db.$transaction(async (tx) => {
    await tx.companyDomain.update({ where: { id: d.id }, data: ok ? { status: "VERIFIED", verifiedAt: new Date(), lastCheckAt: new Date(), lastError: null } : { lastCheckAt: new Date(), lastError: error } });
    if (ok) {
      const c = await tx.company.findUniqueOrThrow({ where: { id: companyId }, select: { customDomain: true } });
      const other = await tx.company.findFirst({ where: { customDomain: d.domain, id: { not: companyId } } });
      if (other) throw conflict("Este domínio já está em uso por outra empresa.");
      if (!c.customDomain) await tx.company.update({ where: { id: companyId }, data: { customDomain: d.domain } });
      await audit({ action: "domain.verified", companyId, actorUserId: ctx.userId, entityType: "domain", entityId: d.id, metadata: { domain: d.domain } }, tx);
    }
  });
  return { ok, error };
}

export async function setPrimaryDomain(ctx: AuthContext, id: string) {
  assertCan(ctx, "company.settings");
  const companyId = ctx.companyId!;
  await assertDomainFeature(companyId);
  const d = await db.companyDomain.findFirst({ where: { id, companyId, status: "VERIFIED" } });
  if (!d) throw invalid("Verifique o domínio antes de torná-lo principal.");
  await db.company.update({ where: { id: companyId }, data: { customDomain: d.domain } });
  await audit({ action: "domain.primary", companyId, actorUserId: ctx.userId, entityType: "domain", entityId: d.id, metadata: { domain: d.domain } });
}

export async function removeDomain(ctx: AuthContext, id: string) {
  assertCan(ctx, "company.settings");
  const companyId = ctx.companyId!;
  const d = await db.companyDomain.findFirst({ where: { id, companyId } });
  if (!d) throw notFound("Domínio não encontrado.");
  await db.$transaction(async (tx) => {
    await tx.companyDomain.delete({ where: { id: d.id } });
    const c = await tx.company.findUniqueOrThrow({ where: { id: companyId }, select: { customDomain: true } });
    if (c.customDomain === d.domain) {
      const next = await tx.companyDomain.findFirst({ where: { companyId, status: "VERIFIED" }, orderBy: { verifiedAt: "asc" } });
      await tx.company.update({ where: { id: companyId }, data: { customDomain: next?.domain ?? null } });
    }
    await audit({ action: "domain.removed", companyId, actorUserId: ctx.userId, entityType: "domain", entityId: d.id, metadata: { domain: d.domain } }, tx);
  });
}
