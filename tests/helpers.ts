import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { createSession, loadSession } from "@/lib/auth/session";
import { buildContext } from "@/lib/rbac/context";
import { testOutbox } from "@/lib/mail";

export const uid = () => randomBytes(4).toString("hex");
export const PASSWORD = "SenhaForte123";

export async function role(key: string) {
  return db.role.findFirstOrThrow({ where: { companyId: null, key } });
}

export async function makeCompany(name = "Empresa") {
  const s = uid();
  return db.company.create({ data: { name: `${name} ${s}`, slug: `empresa-${s}`, branding: { create: { displayName: name } } } });
}

/** Cria usuário ativo com vínculo e devolve o contexto de autorização de uma sessão real. */
export async function makeUser(opts: { companyId?: string; roleKey?: string; platformRoleKey?: string; email?: string } = {}) {
  const email = opts.email ?? `u-${uid()}@teste.com.br`;
  const user = await db.user.create({
    data: {
      email, name: `Usuário ${uid()}`, passwordHash: await hashPassword(PASSWORD), status: "ACTIVE", emailVerifiedAt: new Date(),
      platformRoleId: opts.platformRoleKey ? (await role(opts.platformRoleKey)).id : null,
    },
  });
  if (opts.companyId) {
    await db.membership.create({ data: { userId: user.id, companyId: opts.companyId, roleId: (await role(opts.roleKey ?? "student")).id } });
  }
  const ctx = await contextFor(user.id, opts.companyId);
  return { user, ctx };
}

export async function contextFor(userId: string, companyId?: string | null) {
  const { token } = await createSession(userId, { mfaVerified: true, activeCompanyId: companyId ?? null });
  const s = await loadSession(token);
  if (!s) throw new Error("sessão inválida");
  return buildContext(s);
}

/** Extrai o token do último e-mail enviado para o endereço. */
export function tokenFromMail(to: string, path: string) {
  const mail = [...testOutbox].reverse().find((m) => m.to === to);
  const m = mail?.text.match(new RegExp(`${path}/([A-Za-z0-9_-]+)`));
  if (!m) throw new Error(`token de ${path} não encontrado para ${to}`);
  return m[1];
}
