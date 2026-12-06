import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { AppError, invalid } from "@/lib/errors";
import { hashPassword, passwordSchema, verifyPassword } from "@/lib/auth/password";
import { consumeToken, issueToken } from "@/lib/auth/tokens";
import { createSession, revokeAllUserSessions, revokeSession, type RequestMeta } from "@/lib/auth/session";
import { matchRecoveryCode, newMfaSecret, newRecoveryCodes, verifyTotp, verifyTotpPlain } from "@/lib/auth/mfa";
import { decrypt } from "@/lib/crypto";
import { appUrl, sendMail } from "@/lib/mail";
import { clearRateLimit, rateLimit } from "@/lib/ratelimit";
import { DEFAULT_SIGNUP_ROLE_KEY } from "@/lib/rbac/permissions";
import { emailSchema, nameSchema } from "@/server/validation";
import type { AuthContext } from "@/lib/rbac/context";
import { assertLimit } from "@/server/saas/limits";

export const TERMS_VERSION = "2026-12";

const requireVerification = () => process.env.REQUIRE_EMAIL_VERIFICATION !== "false";

// ---------------------------------------------------------------- cadastro

export const signupSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  password: passwordSchema,
  acceptTerms: z.literal("on", { error: "É preciso aceitar os termos de uso e a política de privacidade." }),
  marketingEmail: z.string().optional(),
});

/** Cadastro público de aluno na empresa do site. */
export async function signup(input: unknown, companyId: string, meta: RequestMeta) {
  const data = signupSchema.parse(input);
  await rateLimit(`signup:${meta.ip ?? "?"}`, 10, 3600_000);

  const existing = await db.user.findUnique({ where: { email: data.email } });
  if (existing) {
    // Não revela que o e-mail existe: avisa o titular por e-mail.
    await sendMail({
      to: data.email,
      subject: "Tentativa de cadastro com seu e-mail",
      text: `Alguém tentou criar uma conta com este e-mail. Se foi você, entre em ${appUrl("/entrar")} ou recupere sua senha em ${appUrl("/recuperar-senha")}.`,
    });
    return { needsVerification: true };
  }

  const role = await db.role.findFirst({ where: { companyId: null, key: DEFAULT_SIGNUP_ROLE_KEY } });
  if (!role) throw new Error("Cargo padrão de aluno não encontrado. Rode o seed.");

  const passwordHash = await hashPassword(data.password);
  const verify = requireVerification();
  const user = await db.$transaction(async (tx) => {
    await assertLimit(companyId, "students", 1, tx);
    const u = await tx.user.create({
      data: {
        name: data.name,
        email: data.email,
        passwordHash,
        status: verify ? "PENDING" : "ACTIVE",
        emailVerifiedAt: verify ? null : new Date(),
        memberships: { create: { companyId, roleId: role.id } },
        consents: {
          create: [
            { type: "TERMS", version: TERMS_VERSION, ip: meta.ip },
            { type: "PRIVACY", version: TERMS_VERSION, ip: meta.ip },
            ...(data.marketingEmail === "on" ? [{ type: "MARKETING_EMAIL", version: TERMS_VERSION, ip: meta.ip }] : []),
          ],
        },
      },
    });
    await audit({ action: "auth.signup", companyId, actorUserId: u.id, entityType: "user", entityId: u.id, ...meta }, tx);
    return u;
  });

  if (verify) await sendVerificationEmail(user.id, user.email, user.name);
  return { needsVerification: verify, userId: user.id };
}

export async function sendVerificationEmail(userId: string, email: string, name: string) {
  const token = await issueToken(userId, "EMAIL_VERIFY");
  await sendMail({
    to: email,
    subject: "Confirme seu e-mail",
    text: `Olá, ${name}!\n\nConfirme seu e-mail para ativar sua conta:\n${appUrl(`/confirmar-email/${token}`)}\n\nO link vale por 48 horas.`,
  });
}

export async function resendVerification(emailInput: unknown, meta: RequestMeta) {
  const email = emailSchema.parse(emailInput);
  await rateLimit(`resend:${email}`, 3, 3600_000);
  const user = await db.user.findUnique({ where: { email } });
  if (user && user.status === "PENDING" && !user.emailVerifiedAt && user.passwordHash) {
    await sendVerificationEmail(user.id, user.email, user.name);
  }
  void meta;
}

export async function verifyEmail(token: string, meta: RequestMeta) {
  const t = await consumeToken(token, ["EMAIL_VERIFY"]);
  if (!t) return false;
  await db.$transaction(async (tx) => {
    const u = await tx.user.findUniqueOrThrow({ where: { id: t.userId } });
    await tx.user.update({
      where: { id: u.id },
      data: { emailVerifiedAt: new Date(), status: u.status === "PENDING" ? "ACTIVE" : u.status },
    });
    await audit({ action: "auth.email_verified", actorUserId: u.id, entityType: "user", entityId: u.id, ...meta }, tx);
  });
  return true;
}

// ---------------------------------------------------------------- login

export const loginSchema = z.object({ email: emailSchema, password: z.string().min(1).max(200) });

export type LoginResult =
  | { status: "ok"; token: string; mfaRequired: boolean }
  | { status: "unverified" };

export async function login(input: unknown, meta: RequestMeta): Promise<LoginResult> {
  const data = loginSchema.parse(input);
  await rateLimit(`login-ip:${meta.ip ?? "?"}`, 30, 15 * 60_000);
  await rateLimit(`login:${data.email}`, 8, 15 * 60_000);

  const user = await db.user.findUnique({ where: { email: data.email } });
  const ok = await verifyPassword(data.password, user?.passwordHash);
  if (!user || !ok) {
    if (user) await audit({ action: "auth.login_failed", actorUserId: user.id, entityType: "user", entityId: user.id, ...meta });
    throw new AppError("UNAUTHENTICATED", "E-mail ou senha incorretos.");
  }
  if (user.status === "PENDING" && !user.emailVerifiedAt) return { status: "unverified" };
  if (user.status !== "ACTIVE") throw new AppError("FORBIDDEN", "Sua conta está suspensa. Fale com o suporte.");

  await clearRateLimit(`login:${data.email}`);
  const first = await db.membership.findFirst({
    where: { userId: user.id, status: "ACTIVE", company: { status: "ACTIVE" } },
    orderBy: { createdAt: "asc" },
  });
  const { token, session } = await createSession(user.id, {
    ...meta,
    activeCompanyId: first?.companyId ?? null,
    mfaVerified: !user.mfaEnabled,
  });
  await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await audit({ action: "auth.login", companyId: first?.companyId, actorUserId: user.id, entityType: "session", entityId: session.id, ...meta });
  return { status: "ok", token, mfaRequired: user.mfaEnabled };
}

/** Segundo fator do login: código TOTP ou código de recuperação. */
export async function completeMfaLogin(ctx: AuthContext, codeInput: unknown) {
  const code = z.string().trim().min(6).max(20).parse(codeInput);
  await rateLimit(`mfa:${ctx.userId}`, 6, 15 * 60_000);
  const user = await db.user.findUniqueOrThrow({ where: { id: ctx.userId } });
  if (!user.mfaEnabled || !user.mfaSecretEnc) return;

  let ok = verifyTotp(user.mfaSecretEnc, code);
  if (!ok) {
    const idx = await matchRecoveryCode(code, user.mfaRecoveryHashes);
    if (idx >= 0) {
      ok = true;
      await db.user.update({
        where: { id: user.id },
        data: { mfaRecoveryHashes: user.mfaRecoveryHashes.filter((_, i) => i !== idx) },
      });
    }
  }
  if (!ok) {
    await audit({ action: "auth.mfa_failed", actorUserId: user.id, ip: ctx.ip, userAgent: ctx.userAgent });
    throw invalid("Código inválido.");
  }
  await clearRateLimit(`mfa:${ctx.userId}`);
  await db.session.update({ where: { id: ctx.sessionId }, data: { mfaVerified: true } });
}

export async function logout(ctx: AuthContext) {
  await revokeSession(ctx.sessionId);
  await audit({ action: "auth.logout", actorUserId: ctx.userId, ip: ctx.ip, userAgent: ctx.userAgent });
}

// ---------------------------------------------------------------- senha

export async function requestPasswordReset(emailInput: unknown, meta: RequestMeta) {
  const email = emailSchema.parse(emailInput);
  await rateLimit(`reset-ip:${meta.ip ?? "?"}`, 10, 3600_000);
  await rateLimit(`reset:${email}`, 3, 3600_000);
  const user = await db.user.findUnique({ where: { email } });
  // Resposta idêntica exista ou não o e-mail.
  if (!user || user.status === "SUSPENDED") return;
  const token = await issueToken(user.id, "PASSWORD_RESET");
  await sendMail({
    to: user.email,
    subject: "Redefinição de senha",
    text: `Olá, ${user.name}.\n\nPara criar uma nova senha, acesse:\n${appUrl(`/redefinir-senha/${token}`)}\n\nO link vale por 1 hora. Se você não pediu, ignore este e-mail.`,
  });
  await audit({ action: "auth.password_reset_requested", actorUserId: user.id, entityType: "user", entityId: user.id, ...meta });
}

/** Usado tanto na redefinição de senha quanto na aceitação de convite. */
export async function resetPassword(tokenInput: unknown, passwordInput: unknown, meta: RequestMeta) {
  const token = z.string().min(10).max(200).parse(tokenInput);
  const password = passwordSchema.parse(passwordInput);
  const t = await consumeToken(token, ["PASSWORD_RESET", "INVITE"]);
  if (!t) throw invalid("Link inválido ou expirado. Solicite um novo.");
  const passwordHash = await hashPassword(password);
  await db.$transaction(async (tx) => {
    const u = await tx.user.findUniqueOrThrow({ where: { id: t.userId } });
    await tx.user.update({
      where: { id: u.id },
      data: {
        passwordHash,
        // Abrir o link recebido por e-mail comprova a posse do endereço.
        emailVerifiedAt: u.emailVerifiedAt ?? new Date(),
        status: u.status === "PENDING" ? "ACTIVE" : u.status,
      },
    });
    await tx.session.updateMany({ where: { userId: u.id, revokedAt: null }, data: { revokedAt: new Date() } });
    await audit({ action: "auth.password_reset", actorUserId: u.id, entityType: "user", entityId: u.id, metadata: { via: t.type }, ...meta }, tx);
  });
}

export async function changePassword(ctx: AuthContext, currentInput: unknown, nextInput: unknown) {
  const next = passwordSchema.parse(nextInput);
  await rateLimit(`chpw:${ctx.userId}`, 5, 15 * 60_000);
  const user = await db.user.findUniqueOrThrow({ where: { id: ctx.userId } });
  if (!(await verifyPassword(String(currentInput ?? ""), user.passwordHash))) throw invalid("Senha atual incorreta.");
  await db.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(next) } });
  await revokeAllUserSessions(user.id, ctx.sessionId);
  await audit({ action: "auth.password_changed", actorUserId: user.id, entityType: "user", entityId: user.id, ip: ctx.ip, userAgent: ctx.userAgent });
}

// ---------------------------------------------------------------- MFA

/** Gera um segredo provisório; só é gravado após confirmação com um código válido. */
export function startMfaSetup() {
  return newMfaSecret();
}

export async function confirmMfaSetup(ctx: AuthContext, secretEnc: string, code: string) {
  const user = await db.user.findUniqueOrThrow({ where: { id: ctx.userId } });
  if (user.mfaEnabled) throw invalid("A verificação em duas etapas já está ativa.");
  let secret: string;
  try { secret = decrypt(secretEnc); } catch { throw invalid("Configuração expirada. Recomece."); }
  if (!verifyTotpPlain(secret, code)) throw invalid("Código inválido. Confira o horário do celular e tente de novo.");
  const { codes, hashes } = await newRecoveryCodes();
  await db.user.update({ where: { id: user.id }, data: { mfaEnabled: true, mfaSecretEnc: secretEnc, mfaRecoveryHashes: hashes } });
  await db.session.update({ where: { id: ctx.sessionId }, data: { mfaVerified: true } });
  await audit({ action: "auth.mfa_enabled", actorUserId: user.id, entityType: "user", entityId: user.id, ip: ctx.ip, userAgent: ctx.userAgent });
  return codes;
}

export async function disableMfa(ctx: AuthContext, passwordInput: unknown) {
  const user = await db.user.findUniqueOrThrow({ where: { id: ctx.userId } });
  if (!(await verifyPassword(String(passwordInput ?? ""), user.passwordHash))) throw invalid("Senha incorreta.");
  await db.user.update({ where: { id: user.id }, data: { mfaEnabled: false, mfaSecretEnc: null, mfaRecoveryHashes: [] } });
  await audit({ action: "auth.mfa_disabled", actorUserId: user.id, entityType: "user", entityId: user.id, ip: ctx.ip, userAgent: ctx.userAgent });
}

// ---------------------------------------------------------------- sessões

export async function listMySessions(ctx: AuthContext) {
  return db.session.findMany({
    where: { userId: ctx.userId, revokedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { lastSeenAt: "desc" },
    select: { id: true, ip: true, userAgent: true, createdAt: true, lastSeenAt: true },
  });
}

export async function revokeMySession(ctx: AuthContext, sessionId: string) {
  const r = await db.session.updateMany({ where: { id: sessionId, userId: ctx.userId, revokedAt: null }, data: { revokedAt: new Date() } });
  if (r.count) await audit({ action: "auth.session_revoked", actorUserId: ctx.userId, entityType: "session", entityId: sessionId, ip: ctx.ip, userAgent: ctx.userAgent });
}

/** Troca a empresa ativa da sessão (somente empresas com vínculo, ou qualquer uma para a plataforma). */
export async function switchCompany(ctx: AuthContext, companyId: string) {
  const allowed = ctx.platform?.permissions.has("platform.companies.manage")
    ? await db.company.findUnique({ where: { id: companyId } })
    : await db.membership.findFirst({ where: { userId: ctx.userId, companyId, status: "ACTIVE", company: { status: "ACTIVE" } } });
  if (!allowed) throw new AppError("FORBIDDEN", "Você não tem acesso a esta empresa.");
  await db.session.update({ where: { id: ctx.sessionId }, data: { activeCompanyId: companyId } });
}
