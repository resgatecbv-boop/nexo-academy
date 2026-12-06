import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { can } from "@/lib/rbac/context";
import * as users from "@/server/users";
import * as roles from "@/server/roles";
import * as companies from "@/server/companies";
import * as branding from "@/server/branding";
import { listAudit } from "@/server/audit-query";
import { contextFor, makeCompany, makeUser, role, uid } from "./helpers";

describe("isolamento entre empresas", () => {
  it("administrador da empresa A não vê nem altera usuários da empresa B", async () => {
    const a = await makeCompany("A"), b = await makeCompany("B");
    const { ctx: adminA } = await makeUser({ companyId: a.id, roleKey: "company_admin" });
    const { user: alunoB } = await makeUser({ companyId: b.id });

    const list = await users.listUsers(adminA, {});
    expect(list.rows.every((m) => m.companyId === a.id)).toBe(true);
    expect(list.rows.some((m) => m.userId === alunoB.id)).toBe(false);

    await expect(users.getUserInCompany(adminA, alunoB.id)).rejects.toThrow(/não encontrado/);
    await expect(users.updateUserProfile(adminA, alunoB.id, { name: "Invasor" })).rejects.toThrow();
    await expect(users.setMembershipStatus(adminA, alunoB.id, "SUSPENDED")).rejects.toThrow();
    expect((await db.user.findUniqueOrThrow({ where: { id: alunoB.id } })).name).not.toBe("Invasor");
  });

  it("cargo personalizado de B não pode ser usado em A", async () => {
    const a = await makeCompany("A"), b = await makeCompany("B");
    const { ctx: adminA } = await makeUser({ companyId: a.id, roleKey: "company_admin" });
    const { ctx: adminB } = await makeUser({ companyId: b.id, roleKey: "company_admin" });
    const roleB = await roles.createRole(adminB, { name: `Monitor ${uid()}`, permissions: ["learning.self"] });
    await expect(roles.getRole(adminA, roleB.id)).rejects.toThrow();
    await expect(users.createUser(adminA, { name: "Fulano", email: `f-${uid()}@t.com`, roleId: roleB.id })).rejects.toThrow(/Cargo inválido/);
  });

  it("auditoria e identidade visual ficam restritas à empresa", async () => {
    const a = await makeCompany("A"), b = await makeCompany("B");
    const { ctx: adminA } = await makeUser({ companyId: a.id, roleKey: "company_admin" });
    const { ctx: adminB } = await makeUser({ companyId: b.id, roleKey: "company_admin" });
    await branding.updateBranding(adminB, { displayName: "Empresa B", primaryColor: "#123456", secondaryColor: "#000000", accentColor: "#FFFFFF", defaultTheme: "DARK" });
    const auditA = await listAudit(adminA, { scope: "all" });
    expect(auditA.all).toBe(false);
    expect(auditA.rows.every((r) => r.companyId === a.id)).toBe(true);
    expect((await db.branding.findUniqueOrThrow({ where: { companyId: a.id } })).primaryColor).not.toBe("#123456");
  });

  it("empresas só são gerenciadas pela plataforma", async () => {
    const a = await makeCompany("A");
    const { ctx: adminA } = await makeUser({ companyId: a.id, roleKey: "company_admin" });
    await expect(companies.listCompanies(adminA)).rejects.toThrow();
    await expect(companies.createCompany(adminA, { name: "Nova", slug: `nova-${uid()}` })).rejects.toThrow();
    await expect(companies.setBusinessModes(adminA, a.id, ["marketplace"])).rejects.toThrow();
  });
});

describe("permissões por cargo", () => {
  it("professor e aluno não acessam a administração", async () => {
    const a = await makeCompany();
    const { ctx: prof } = await makeUser({ companyId: a.id, roleKey: "teacher" });
    const { ctx: aluno } = await makeUser({ companyId: a.id, roleKey: "student" });
    for (const ctx of [prof, aluno]) {
      expect(can(ctx, "dashboard.view")).toBe(false);
      await expect(users.listUsers(ctx, {})).rejects.toThrow(/permissão/);
      await expect(roles.createRole(ctx, { name: "X", permissions: [] })).rejects.toThrow(/permissão/);
      await expect(branding.updateBranding(ctx, { displayName: "X", primaryColor: "#000000", secondaryColor: "#000000", accentColor: "#000000", defaultTheme: "LIGHT" })).rejects.toThrow(/permissão/);
    }
  });

  it("suporte consulta usuários mas não altera", async () => {
    const a = await makeCompany();
    const { ctx: sup } = await makeUser({ companyId: a.id, roleKey: "support" });
    const { user: aluno } = await makeUser({ companyId: a.id });
    expect((await users.getUserInCompany(sup, aluno.id)).userId).toBe(aluno.id);
    await expect(users.updateUserProfile(sup, aluno.id, { name: "Novo Nome" })).rejects.toThrow(/permissão/);
  });

  it("vínculo suspenso remove o acesso àquela empresa", async () => {
    const a = await makeCompany();
    const { ctx: admin } = await makeUser({ companyId: a.id, roleKey: "company_admin" });
    const { user: gestor } = await makeUser({ companyId: a.id, roleKey: "business_manager" });
    await users.setMembershipStatus(admin, gestor.id, "SUSPENDED");
    const ctx = await contextFor(gestor.id, a.id);
    expect(ctx.companyId).toBeNull();
    expect(can(ctx, "users.read")).toBe(false);
  });
});

describe("prevenção de escalada de privilégios", () => {
  it("ninguém cria cargo com permissões que não possui", async () => {
    const a = await makeCompany();
    const { ctx: gestor } = await makeUser({ companyId: a.id, roleKey: "company_admin" });
    await expect(roles.createRole(gestor, { name: "Super", permissions: ["platform.companies.manage"] })).rejects.toThrow(/plataforma/);

    const custom = await db.role.create({ data: { companyId: a.id, key: `lim_${uid()}`, name: "Limitado", permissions: ["users.read", "roles.manage", "roles.read"] } });
    const { user } = await makeUser({ companyId: a.id });
    await db.membership.update({ where: { userId_companyId: { userId: user.id, companyId: a.id } }, data: { roleId: custom.id } });
    const lim = await contextFor(user.id, a.id);
    await expect(roles.createRole(lim, { name: "Mais", permissions: ["users.create"] })).rejects.toThrow(/não possui/);
    await expect(roles.createRole(lim, { name: `Ok ${uid()}`, permissions: ["users.read"] })).resolves.toBeTruthy();
  });

  it("ninguém altera o próprio cargo nem atribui cargo mais poderoso", async () => {
    const a = await makeCompany();
    const { ctx: admin } = await makeUser({ companyId: a.id, roleKey: "company_admin" });
    const { user: bm, ctx: bmCtx } = await makeUser({ companyId: a.id, roleKey: "business_manager" });
    const { user: aluno } = await makeUser({ companyId: a.id });
    const adminRole = await role("company_admin");
    await expect(users.changeUserRole(admin, admin.userId, (await role("student")).id)).rejects.toThrow(/próprio cargo/);
    // gestor empresarial não tem users.assign_role
    await expect(users.changeUserRole(bmCtx, aluno.id, adminRole.id)).rejects.toThrow();
    // gestor empresarial não cadastra usuários da escola (usa o portal da própria empresa)
    await expect(users.createUser(bmCtx, { name: "Novo", email: `n-${uid()}@t.com`, roleId: (await role("employee")).id })).rejects.toThrow();
    // quem cria usuários só atribui cargos cujas permissões possui
    const rec = await db.role.create({ data: { companyId: a.id, key: `rec_${uid()}`, name: "Recrutador", permissions: ["users.read", "users.create", "corporate.self", "learning.self"] } });
    await db.membership.update({ where: { userId_companyId: { userId: bm.id, companyId: a.id } }, data: { roleId: rec.id } });
    const recCtx = await contextFor(bm.id, a.id);
    await expect(users.createUser(recCtx, { name: "Novo", email: `n-${uid()}@t.com`, roleId: adminRole.id })).rejects.toThrow(/não possui/);
    await expect(users.createUser(recCtx, { name: "Colab", email: `c-${uid()}@t.com`, roleId: (await role("employee")).id })).resolves.toBeTruthy();
  });

  it("cargos de sistema e cargos de plataforma são protegidos", async () => {
    const a = await makeCompany();
    const { ctx: admin } = await makeUser({ companyId: a.id, roleKey: "company_admin" });
    const { user: aluno } = await makeUser({ companyId: a.id });
    await expect(roles.updateRole(admin, (await role("student")).id, { name: "Aluno", permissions: ["learning.self", "users.read"] })).rejects.toThrow(/plataforma/);
    await expect(roles.deleteRole(admin, (await role("student")).id)).rejects.toThrow();
    await expect(users.setPlatformRole(admin, aluno.id, "superadmin")).rejects.toThrow(/Proprietário/);
    await expect(users.setGlobalUserStatus(admin, aluno.id, "SUSPENDED")).rejects.toThrow();
  });

  it("edição de cargo preserva permissões que o editor não possui", async () => {
    const a = await makeCompany();
    const { ctx: admin } = await makeUser({ companyId: a.id, roleKey: "company_admin" });
    const r = await db.role.create({ data: { companyId: a.id, key: `x_${uid()}`, name: "Misto", permissions: ["users.read", "platform.owner"] } });
    const updated = await roles.updateRole(admin, r.id, { name: "Misto", permissions: [] });
    expect(updated.permissions).toEqual(["platform.owner"]);
  });

  it("a plataforma mantém pelo menos um Proprietário", async () => {
    const a = await makeCompany();
    const { ctx: owner } = await makeUser({ companyId: a.id, platformRoleKey: "owner" });
    const { user: other } = await makeUser({ companyId: a.id, platformRoleKey: "owner" });
    await expect(users.setPlatformRole(owner, owner.userId, null)).rejects.toThrow(/próprio/);
    await users.setPlatformRole(owner, other.id, "superadmin");
    expect((await db.user.findUniqueOrThrow({ where: { id: other.id }, include: { platformRole: true } })).platformRole?.key).toBe("superadmin");
  });
});

describe("plataforma", () => {
  it("superadministrador cria empresa com administrador convidado e alterna entre empresas", async () => {
    const a = await makeCompany();
    const { ctx: sa } = await makeUser({ companyId: a.id, platformRoleKey: "superadmin" });
    const adminEmail = `adm-${uid()}@t.com`;
    const c = await companies.createCompany(sa, { name: "Cliente Novo", slug: `cliente-${uid()}`, cnpj: "11.222.333/0001-81", adminName: "Admin", adminEmail });
    const m = await db.membership.findFirstOrThrow({ where: { companyId: c.id }, include: { user: true, role: true } });
    expect(m.user.email).toBe(adminEmail);
    expect(m.role.key).toBe("company_admin");
    await expect(companies.createCompany(sa, { name: "Dup", slug: `dup-${uid()}`, cnpj: "11222333000181" })).rejects.toThrow(/CNPJ/);
    await expect(companies.createCompany(sa, { name: "Inv", slug: `inv-${uid()}`, cnpj: "11.111.111/1111-11" })).rejects.toThrow(/CNPJ inválido/);

    const inC = await contextFor(sa.userId, c.id);
    expect(inC.companyId).toBe(c.id);
    expect(can(inC, "users.read")).toBe(true);
  });

  it("toda alteração administrativa gera registro de auditoria", async () => {
    const a = await makeCompany();
    const { ctx: admin } = await makeUser({ companyId: a.id, roleKey: "company_admin" });
    const u = await users.createUser(admin, { name: "Pessoa Teste", email: `p-${uid()}@t.com`, roleId: (await role("student")).id });
    await users.changeUserRole(admin, u.id, (await role("instructor")).id);
    const actions = (await db.auditLog.findMany({ where: { companyId: a.id, actorUserId: admin.userId } })).map((x) => x.action);
    expect(actions).toEqual(expect.arrayContaining(["user.created", "user.role_changed"]));
  });
});
