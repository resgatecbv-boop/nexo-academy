import { describe, expect, it } from "vitest";
import { authenticator } from "otplib";
import { db } from "@/lib/db";
import { testOutbox } from "@/lib/mail";
import { loadSession } from "@/lib/auth/session";
import { buildContext, can } from "@/lib/rbac/context";
import { decrypt } from "@/lib/crypto";
import * as auth from "@/server/auth";
import { contextFor, makeCompany, makeUser, PASSWORD, tokenFromMail, uid } from "./helpers";

const meta = { ip: "203.0.113.10", userAgent: "vitest" };

describe("cadastro e confirmação de e-mail", () => {
  it("cria aluno pendente, envia confirmação e só permite login após confirmar", async () => {
    const company = await makeCompany();
    const email = `aluno-${uid()}@teste.com.br`;
    const r = await auth.signup({ name: "Maria Silva", email: email.toUpperCase(), password: PASSWORD, acceptTerms: "on" }, company.id, meta);
    expect(r.needsVerification).toBe(true);

    const user = await db.user.findUniqueOrThrow({ where: { email }, include: { memberships: { include: { role: true } }, consents: true } });
    expect(user.status).toBe("PENDING");
    expect(user.passwordHash).not.toContain(PASSWORD);
    expect(user.memberships[0].role.key).toBe("student");
    expect(user.consents.map((c) => c.type).sort()).toEqual(["PRIVACY", "TERMS"]);

    expect(await auth.login({ email, password: PASSWORD }, meta)).toEqual({ status: "unverified" });

    const token = tokenFromMail(email, "/confirmar-email");
    expect(await auth.verifyEmail(token, meta)).toBe(true);
    expect(await auth.verifyEmail(token, meta)).toBe(false); // uso único

    const login = await auth.login({ email, password: PASSWORD }, meta);
    expect(login.status).toBe("ok");
  });

  it("exige aceite dos termos e senha forte", async () => {
    const company = await makeCompany();
    await expect(auth.signup({ name: "Ana", email: `a-${uid()}@t.com`, password: PASSWORD }, company.id, meta)).rejects.toThrow();
    await expect(auth.signup({ name: "Ana", email: `a-${uid()}@t.com`, password: "curta", acceptTerms: "on" }, company.id, meta)).rejects.toThrow();
  });

  it("não revela se o e-mail já existe", async () => {
    const company = await makeCompany();
    const { user } = await makeUser({ companyId: company.id });
    const r = await auth.signup({ name: "Outro", email: user.email, password: PASSWORD, acceptTerms: "on" }, company.id, meta);
    expect(r.needsVerification).toBe(true);
    expect(await db.user.count({ where: { email: user.email } })).toBe(1);
  });
});

describe("login", () => {
  it("rejeita senha errada com mensagem genérica e registra auditoria", async () => {
    const company = await makeCompany();
    const { user } = await makeUser({ companyId: company.id });
    await expect(auth.login({ email: user.email, password: "errada12345" }, meta)).rejects.toThrow("E-mail ou senha incorretos.");
    await expect(auth.login({ email: `naoexiste-${uid()}@t.com`, password: "errada12345" }, meta)).rejects.toThrow("E-mail ou senha incorretos.");
    expect(await db.auditLog.count({ where: { actorUserId: user.id, action: "auth.login_failed" } })).toBe(1);
  });

  it("bloqueia após muitas tentativas (limite de requisições)", async () => {
    const company = await makeCompany();
    const { user } = await makeUser({ companyId: company.id });
    const m = { ip: `198.51.100.${Math.floor(Math.random() * 250)}`, userAgent: "x" };
    for (let i = 0; i < 8; i++) await expect(auth.login({ email: user.email, password: "errada12345" }, m)).rejects.toThrow();
    await expect(auth.login({ email: user.email, password: PASSWORD }, m)).rejects.toThrow(/Muitas tentativas/);
  });

  it("conta suspensa não entra e perde as sessões", async () => {
    const company = await makeCompany();
    const { user } = await makeUser({ companyId: company.id });
    const r = await auth.login({ email: user.email, password: PASSWORD }, meta);
    if (r.status !== "ok") throw new Error();
    await db.user.update({ where: { id: user.id }, data: { status: "SUSPENDED" } });
    expect(await loadSession(r.token)).toBeNull();
    await expect(auth.login({ email: user.email, password: PASSWORD }, meta)).rejects.toThrow(/suspensa/);
  });
});

describe("recuperação de senha", () => {
  it("token de uso único, troca a senha e encerra sessões antigas", async () => {
    const company = await makeCompany();
    const { user } = await makeUser({ companyId: company.id });
    const old = await auth.login({ email: user.email, password: PASSWORD }, meta);
    if (old.status !== "ok") throw new Error();

    await auth.requestPasswordReset(user.email, meta);
    const token = tokenFromMail(user.email, "/redefinir-senha");
    await auth.resetPassword(token, "NovaSenha456", meta);
    await expect(auth.resetPassword(token, "OutraSenha789", meta)).rejects.toThrow(/inválido ou expirado/);

    expect(await loadSession(old.token)).toBeNull();
    await expect(auth.login({ email: user.email, password: PASSWORD }, meta)).rejects.toThrow();
    expect((await auth.login({ email: user.email, password: "NovaSenha456" }, meta)).status).toBe("ok");
  });

  it("e-mail inexistente não gera erro nem envio", async () => {
    const before = testOutbox.length;
    await auth.requestPasswordReset(`ninguem-${uid()}@t.com`, meta);
    expect(testOutbox.length).toBe(before);
  });

  it("token expirado é recusado", async () => {
    const company = await makeCompany();
    const { user } = await makeUser({ companyId: company.id });
    await auth.requestPasswordReset(user.email, meta);
    const token = tokenFromMail(user.email, "/redefinir-senha");
    await db.verificationToken.updateMany({ where: { userId: user.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await expect(auth.resetPassword(token, "NovaSenha456", meta)).rejects.toThrow();
  });
});

describe("verificação em duas etapas (MFA)", () => {
  it("ativa com código válido, exige no login e aceita código de recuperação uma única vez", async () => {
    const company = await makeCompany();
    const { user, ctx } = await makeUser({ companyId: company.id, roleKey: "company_admin" });
    const { secretEnc } = auth.startMfaSetup();
    await expect(auth.confirmMfaSetup(ctx, secretEnc, "000000")).rejects.toThrow();
    const codes = await auth.confirmMfaSetup(ctx, secretEnc, authenticator.generate(decrypt(secretEnc)));
    expect(codes).toHaveLength(8);

    const r = await auth.login({ email: user.email, password: PASSWORD }, meta);
    if (r.status !== "ok") throw new Error();
    expect(r.mfaRequired).toBe(true);
    const pending = await buildContext((await loadSession(r.token))!);
    expect(can(pending, "users.read")).toBe(false); // sem o 2º fator, nenhuma permissão vale

    await expect(auth.completeMfaLogin(pending, "123456")).rejects.toThrow();
    await auth.completeMfaLogin(pending, codes[0]);
    const done = await buildContext((await loadSession(r.token))!);
    expect(can(done, "users.read")).toBe(true);

    const r2 = await auth.login({ email: user.email, password: PASSWORD }, meta);
    if (r2.status !== "ok") throw new Error();
    const p2 = await buildContext((await loadSession(r2.token))!);
    await expect(auth.completeMfaLogin(p2, codes[0])).rejects.toThrow(); // já usado
  });
});

describe("empresa ativa", () => {
  it("usuário não troca para empresa sem vínculo", async () => {
    const a = await makeCompany("A"), b = await makeCompany("B");
    const { ctx } = await makeUser({ companyId: a.id, roleKey: "company_admin" });
    await expect(auth.switchCompany(ctx, b.id)).rejects.toThrow(/não tem acesso/);
    const fresh = await contextFor(ctx.userId, b.id); // sessão forjada apontando para B
    expect(fresh.companyId).toBe(a.id);
  });
});
