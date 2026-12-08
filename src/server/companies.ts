import { z } from "zod";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { conflict, forbidden, invalid, notFound } from "@/lib/errors";
import { assertCan, can, type AuthContext } from "@/lib/rbac/context";
import { isBusinessMode } from "@/lib/business-modes";
import { issueToken } from "@/lib/auth/tokens";
import { appUrl, sendMail } from "@/lib/mail";
import { cnpjSchema, emailSchema, nameSchema, phoneSchema, slugSchema, stateSchema } from "@/server/validation";

function assertPlatform(ctx: AuthContext) {
  if (!can(ctx, "platform.companies.manage")) throw forbidden();
}

export async function listCompanies(ctx: AuthContext, q?: string) {
  assertPlatform(ctx);
  return db.company.findMany({
    where: q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { slug: { contains: q.toLowerCase() } }] } : {},
    orderBy: { createdAt: "asc" },
    include: { _count: { select: { memberships: true } }, subscription: { select: { status: true, plan: { select: { name: true } } } } },
  });
}

/** Empresas que o usuário pode selecionar como ativa. */
export async function myCompanies(ctx: AuthContext) {
  if (can(ctx, "platform.companies.manage")) {
    return db.company.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, status: true } });
  }
  const ms = await db.membership.findMany({
    where: { userId: ctx.userId, status: "ACTIVE", company: { status: "ACTIVE" } },
    select: { company: { select: { id: true, name: true, status: true } } },
    orderBy: { company: { name: "asc" } },
  });
  return ms.map((m) => m.company);
}

const optional = (max: number) => z.string().trim().max(max).optional().transform((v) => v || null);

const companySchema = z.object({
  name: nameSchema,
  legalName: optional(160),
  cnpj: cnpjSchema,
  email: z.string().trim().optional().transform((v) => v || null).pipe(z.email("E-mail inválido.").nullable()),
  phone: phoneSchema,
  city: optional(80),
  state: stateSchema,
  customDomain: z.string().trim().toLowerCase().optional()
    .transform((v) => v || null)
    .refine((v) => v === null || /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(v), "Domínio inválido."),
});

function uniqueError(e: unknown): never {
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
    // Prisma 6 informa target; o adapter PostgreSQL do Prisma 7 pode informar a constraint.
    const t = (JSON.stringify(e.meta ?? {}) + " " + e.message).toLowerCase();
    if (t.includes("slug")) throw conflict("Este identificador já está em uso.");
    if (t.includes("cnpj")) throw conflict("Este CNPJ já está cadastrado.");
    if (t.includes("customdomain")) throw conflict("Este domínio já está em uso.");
    throw conflict("Registro duplicado.");
  }
  throw e;
}

export async function createCompany(ctx: AuthContext, input: unknown) {
  assertPlatform(ctx);
  const raw = input as Record<string, unknown>;
  const data = companySchema.extend({ slug: slugSchema, adminName: nameSchema.optional().or(z.literal("")), adminEmail: emailSchema.optional().or(z.literal("")) }).parse(raw);
  const adminRole = await db.role.findFirst({ where: { companyId: null, key: "company_admin" } });
  if (!adminRole) throw new Error("Rode o seed: cargo company_admin ausente.");

  let company;
  try {
    company = await db.$transaction(async (tx) => {
      const { adminName, adminEmail, ...companyData } = data;
      const c = await tx.company.create({
        data: { ...companyData, enabledModes: ["own_school", "training_company", "single_courses"], branding: { create: { displayName: data.name } } },
      });
      await audit({ action: "company.created", companyId: c.id, actorUserId: ctx.userId, entityType: "company", entityId: c.id, metadata: { name: c.name }, ip: ctx.ip, userAgent: ctx.userAgent }, tx);
      if (adminEmail) {
        const existing = await tx.user.findUnique({ where: { email: adminEmail } });
        const u = existing ?? (await tx.user.create({ data: { email: adminEmail, name: adminName || adminEmail, status: "PENDING" } }));
        await tx.membership.create({ data: { userId: u.id, companyId: c.id, roleId: adminRole.id } });
        await audit({ action: "user.created", companyId: c.id, actorUserId: ctx.userId, entityType: "user", entityId: u.id, metadata: { role: "company_admin" }, ip: ctx.ip, userAgent: ctx.userAgent }, tx);
      }
      return c;
    });
  } catch (e) { uniqueError(e); }

  if (data.adminEmail) {
    const u = await db.user.findUniqueOrThrow({ where: { email: data.adminEmail } });
    const link = u.passwordHash ? appUrl("/entrar") : appUrl(`/definir-senha/${await issueToken(u.id, "INVITE")}`);
    await sendMail({
      to: u.email,
      subject: `Você administra ${company.name} na Nexo Academy`,
      text: `Olá, ${u.name}.\n\nVocê foi definido como administrador de ${company.name}.\nAcesse: ${link}`,
    });
  }
  return company;
}

export async function getCompany(ctx: AuthContext, id: string) {
  if (!can(ctx, "platform.companies.manage") && id !== ctx.companyId) throw notFound();
  const c = await db.company.findUnique({ where: { id }, include: { branding: true } });
  if (!c) throw notFound();
  return c;
}

/** Dados cadastrais: plataforma em qualquer empresa; administrador só na própria. */
export async function updateCompany(ctx: AuthContext, id: string, input: unknown) {
  const isPlatform = can(ctx, "platform.companies.manage");
  if (!isPlatform) {
    if (id !== ctx.companyId) throw notFound();
    assertCan(ctx, "company.settings");
  }
  const before = await getCompany(ctx, id);
  const schema = isPlatform ? companySchema.extend({ slug: slugSchema }) : companySchema.omit({ customDomain: true });
  const data = schema.parse(input);
  try {
    await db.$transaction(async (tx) => {
      await tx.company.update({ where: { id }, data });
      await audit({ action: "company.updated", companyId: id, actorUserId: ctx.userId, entityType: "company", entityId: id, metadata: { fields: Object.keys(data) }, ip: ctx.ip, userAgent: ctx.userAgent }, tx);
    });
  } catch (e) { uniqueError(e); }
  void before;
}

export async function setCompanyStatus(ctx: AuthContext, id: string, status: "ACTIVE" | "SUSPENDED") {
  assertPlatform(ctx);
  await getCompany(ctx, id);
  if (status === "SUSPENDED" && id === ctx.companyId) throw invalid("Troque a empresa ativa antes de suspender esta.");
  await db.$transaction(async (tx) => {
    await tx.company.update({ where: { id }, data: { status } });
    await audit({ action: status === "SUSPENDED" ? "company.suspended" : "company.reactivated", companyId: id, actorUserId: ctx.userId, entityType: "company", entityId: id, ip: ctx.ip, userAgent: ctx.userAgent }, tx);
  });
}

/** Modalidades de negócio: decisão do proprietário/superadmin da plataforma. */
export async function setBusinessModes(ctx: AuthContext, id: string, modes: string[]) {
  assertPlatform(ctx);
  await getCompany(ctx, id);
  const clean = [...new Set(modes)].filter(isBusinessMode);
  await db.$transaction(async (tx) => {
    await tx.company.update({ where: { id }, data: { enabledModes: clean } });
    await audit({ action: "company.settings_updated", companyId: id, actorUserId: ctx.userId, entityType: "company", entityId: id, metadata: { enabledModes: clean }, ip: ctx.ip, userAgent: ctx.userAgent }, tx);
  });
}
