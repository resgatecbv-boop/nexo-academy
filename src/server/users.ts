import { z } from "zod";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { conflict, forbidden, invalid, notFound } from "@/lib/errors";
import { assertCan, can, isOwner, type AuthContext } from "@/lib/rbac/context";
import { issueToken } from "@/lib/auth/tokens";
import { revokeAllUserSessions } from "@/lib/auth/session";
import { appUrl, sendMail } from "@/lib/mail";
import { assertCanGrant, assignableRolesWhere } from "@/server/roles";
import { emailSchema, nameSchema, profileSchema } from "@/server/validation";
import { assertLimit, isLearnerRole } from "@/server/saas/limits";

const PAGE_SIZE = 20;

const userListSelect = {
  id: true, name: true, email: true, status: true, createdAt: true, lastLoginAt: true, mfaEnabled: true,
  platformRole: { select: { name: true } },
} satisfies Prisma.UserSelect;

export async function listUsers(ctx: AuthContext, opts: { q?: string; status?: string; roleId?: string; page?: number }) {
  assertCan(ctx, "users.read");
  const companyId = ctx.companyId!;
  const page = Math.max(1, Math.floor(opts.page ?? 1));
  const where: Prisma.MembershipWhereInput = {
    companyId,
    ...(opts.status === "SUSPENDED" ? { status: "SUSPENDED" } : opts.status === "ACTIVE" ? { status: "ACTIVE", user: { status: "ACTIVE" } } : opts.status === "PENDING" ? { user: { status: "PENDING" } } : {}),
    ...(opts.roleId ? { roleId: opts.roleId } : {}),
    ...(opts.q
      ? { user: { OR: [{ name: { contains: opts.q, mode: "insensitive" } }, { email: { contains: opts.q.toLowerCase() } }] } }
      : {}),
  };
  const [total, rows] = await db.$transaction([
    db.membership.count({ where }),
    db.membership.findMany({
      where,
      include: { user: { select: userListSelect }, role: { select: { id: true, name: true } } },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
  ]);
  return { total, page, pageSize: PAGE_SIZE, rows };
}

/** Busca um usuário garantindo que ele pertence à empresa ativa do ator. */
export async function getUserInCompany(ctx: AuthContext, userId: string) {
  assertCan(ctx, "users.read");
  const membership = await db.membership.findUnique({
    where: { userId_companyId: { userId, companyId: ctx.companyId! } },
    include: { role: true, user: { include: { platformRole: true } } },
  });
  if (!membership) throw notFound("Usuário não encontrado nesta empresa.");
  return membership;
}

const createUserSchema = z.object({ name: nameSchema, email: emailSchema, roleId: z.string().min(1, "Escolha um cargo.") });

async function loadAssignableRole(ctx: AuthContext, roleId: string) {
  const role = await db.role.findFirst({ where: { id: roleId, ...assignableRolesWhere(ctx.companyId!) } });
  if (!role) throw invalid("Cargo inválido para esta empresa.");
  assertCanGrant(ctx, role.permissions);
  return role;
}

/** Cadastra (ou vincula) um usuário à empresa ativa e envia convite por e-mail. */
export async function createUser(ctx: AuthContext, input: unknown) {
  assertCan(ctx, "users.create");
  const data = createUserSchema.parse(input);
  const companyId = ctx.companyId!;
  const role = await loadAssignableRole(ctx, data.roleId);
  const company = await db.company.findUniqueOrThrow({ where: { id: companyId } });

  const existing = await db.user.findUnique({ where: { email: data.email }, include: { memberships: { where: { companyId } } } });
  if (existing?.memberships.length) throw conflict("Este e-mail já está cadastrado nesta empresa.");

  const user = await db.$transaction(async (tx) => {
    if (isLearnerRole(role.permissions)) await assertLimit(companyId, "students", 1, tx);
    const u = existing
      ? existing
      : await tx.user.create({ data: { name: data.name, email: data.email, status: "PENDING" } });
    await tx.membership.create({ data: { userId: u.id, companyId, roleId: role.id } });
    await audit({ action: "user.created", companyId, actorUserId: ctx.userId, entityType: "user", entityId: u.id, metadata: { role: role.key, existingAccount: !!existing }, ip: ctx.ip, userAgent: ctx.userAgent }, tx);
    return u;
  });

  if (existing && existing.passwordHash) {
    await sendMail({
      to: user.email,
      subject: `Você foi adicionado a ${company.name}`,
      text: `Olá, ${user.name}.\n\nSua conta foi vinculada a ${company.name} com o cargo ${role.name}.\nEntre em ${appUrl("/entrar")} com sua senha atual.`,
    });
  } else {
    const token = await issueToken(user.id, "INVITE");
    await sendMail({
      to: user.email,
      subject: `Convite para ${company.name}`,
      text: `Olá, ${data.name}.\n\nVocê foi convidado para ${company.name} com o cargo ${role.name}.\nCrie sua senha em:\n${appUrl(`/definir-senha/${token}`)}\n\nO link vale por 7 dias.`,
    });
  }
  return user;
}

/** Edição de perfil por administrador. Perfis da plataforma só são editados pela plataforma. */
export async function updateUserProfile(ctx: AuthContext, userId: string, input: unknown) {
  assertCan(ctx, "users.update");
  const m = await getUserInCompany(ctx, userId);
  if (m.user.platformRoleId && !ctx.platform) throw forbidden("Este usuário é administrado pela plataforma.");
  const data = profileSchema.parse(input);
  await saveProfile(userId, data);
  await audit({ action: "user.updated", companyId: ctx.companyId, actorUserId: ctx.userId, entityType: "user", entityId: userId, metadata: { fields: Object.keys(data) }, ip: ctx.ip, userAgent: ctx.userAgent });
}

export async function updateMyProfile(ctx: AuthContext, input: unknown) {
  const data = profileSchema.parse(input);
  await saveProfile(ctx.userId, data);
  await audit({ action: "user.updated", companyId: ctx.companyId, actorUserId: ctx.userId, entityType: "user", entityId: ctx.userId, metadata: { self: true }, ip: ctx.ip, userAgent: ctx.userAgent });
}

async function saveProfile(userId: string, data: z.infer<typeof profileSchema>) {
  try {
    await db.user.update({ where: { id: userId }, data });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw conflict("Este CPF já está cadastrado em outra conta.");
    throw e;
  }
}

export async function changeUserRole(ctx: AuthContext, userId: string, roleId: string) {
  assertCan(ctx, "users.assign_role");
  if (userId === ctx.userId) throw forbidden("Você não pode alterar o seu próprio cargo.");
  const m = await getUserInCompany(ctx, userId);
  if (m.user.platformRoleId && !ctx.platform) throw forbidden("Este usuário é administrado pela plataforma.");
  // Quem não possui todas as permissões do cargo atual do alvo não pode rebaixá-lo nem alterá-lo.
  assertCanGrant(ctx, m.role.permissions);
  const role = await loadAssignableRole(ctx, roleId);
  await db.$transaction(async (tx) => {
    if (isLearnerRole(role.permissions) && !isLearnerRole(m.role.permissions) && m.status === "ACTIVE") await assertLimit(ctx.companyId!, "students", 1, tx);
    await tx.membership.update({ where: { id: m.id }, data: { roleId: role.id } });
    await audit({ action: "user.role_changed", companyId: ctx.companyId, actorUserId: ctx.userId, entityType: "user", entityId: userId, metadata: { from: m.role.key, to: role.key }, ip: ctx.ip, userAgent: ctx.userAgent }, tx);
  });
}

/** Suspende/reativa o acesso do usuário à empresa ativa (não afeta outras empresas). */
export async function setMembershipStatus(ctx: AuthContext, userId: string, status: "ACTIVE" | "SUSPENDED") {
  assertCan(ctx, "users.suspend");
  if (userId === ctx.userId) throw forbidden("Você não pode suspender a si mesmo.");
  const m = await getUserInCompany(ctx, userId);
  if (m.user.platformRoleId && !ctx.platform) throw forbidden("Este usuário é administrado pela plataforma.");
  assertCanGrant(ctx, m.role.permissions);
  await db.$transaction(async (tx) => {
    if (status === "ACTIVE" && m.status !== "ACTIVE" && isLearnerRole(m.role.permissions)) await assertLimit(ctx.companyId!, "students", 1, tx);
    await tx.membership.update({ where: { id: m.id }, data: { status } });
    await audit({ action: status === "SUSPENDED" ? "user.suspended" : "user.reactivated", companyId: ctx.companyId, actorUserId: ctx.userId, entityType: "user", entityId: userId, metadata: { scope: "company" }, ip: ctx.ip, userAgent: ctx.userAgent }, tx);
  });
}

export async function removeMembership(ctx: AuthContext, userId: string) {
  assertCan(ctx, "users.suspend");
  if (userId === ctx.userId) throw forbidden("Você não pode remover a si mesmo.");
  const m = await getUserInCompany(ctx, userId);
  if (m.user.platformRoleId && !ctx.platform) throw forbidden("Este usuário é administrado pela plataforma.");
  assertCanGrant(ctx, m.role.permissions);
  await db.$transaction(async (tx) => {
    await tx.membership.delete({ where: { id: m.id } });
    await audit({ action: "user.membership_removed", companyId: ctx.companyId, actorUserId: ctx.userId, entityType: "user", entityId: userId, ip: ctx.ip, userAgent: ctx.userAgent }, tx);
  });
}

/** Bloqueio global da conta: somente administração da plataforma. */
export async function setGlobalUserStatus(ctx: AuthContext, userId: string, status: "ACTIVE" | "SUSPENDED") {
  if (!can(ctx, "platform.companies.manage")) throw forbidden();
  if (userId === ctx.userId) throw forbidden("Você não pode suspender a si mesmo.");
  const target = await db.user.findUnique({ where: { id: userId }, include: { platformRole: true } });
  if (!target) throw notFound();
  if (target.platformRole?.key === "owner" && !isOwner(ctx)) throw forbidden();
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { status } });
    await audit({ action: status === "SUSPENDED" ? "user.suspended" : "user.reactivated", companyId: ctx.companyId, actorUserId: ctx.userId, entityType: "user", entityId: userId, metadata: { scope: "platform" }, ip: ctx.ip, userAgent: ctx.userAgent }, tx);
  });
  if (status === "SUSPENDED") await revokeAllUserSessions(userId);
}

/** Atribui/remove cargo de plataforma. Somente o Proprietário. Protege o último Proprietário. */
export async function setPlatformRole(ctx: AuthContext, userId: string, roleKey: "owner" | "superadmin" | null) {
  if (!isOwner(ctx)) throw forbidden("Somente o Proprietário altera cargos de plataforma.");
  if (userId === ctx.userId) throw forbidden("Você não pode alterar o seu próprio cargo.");
  const target = await db.user.findUnique({ where: { id: userId }, include: { platformRole: true } });
  if (!target) throw notFound();
  const role = roleKey ? await db.role.findFirst({ where: { companyId: null, key: roleKey, scope: "PLATFORM" } }) : null;
  if (roleKey && !role) throw invalid("Cargo de plataforma inexistente.");
  if (target.platformRole?.key === "owner" && roleKey !== "owner") {
    const owners = await db.user.count({ where: { platformRole: { key: "owner" }, status: "ACTIVE" } });
    if (owners <= 1) throw forbidden("A plataforma precisa de pelo menos um Proprietário ativo.");
  }
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { platformRoleId: role?.id ?? null } });
    await audit({ action: "user.role_changed", companyId: ctx.companyId, actorUserId: ctx.userId, entityType: "user", entityId: userId, metadata: { platformRole: roleKey }, ip: ctx.ip, userAgent: ctx.userAgent }, tx);
  });
  await revokeAllUserSessions(userId);
}

export async function resendInvite(ctx: AuthContext, userId: string) {
  assertCan(ctx, "users.create");
  const m = await getUserInCompany(ctx, userId);
  if (m.user.passwordHash) throw invalid("Este usuário já definiu uma senha.");
  const token = await issueToken(userId, "INVITE");
  await sendMail({
    to: m.user.email,
    subject: "Seu convite para a Nexo Academy",
    text: `Olá, ${m.user.name}.\n\nCrie sua senha em:\n${appUrl(`/definir-senha/${token}`)}\n\nO link vale por 7 dias.`,
  });
}

/** Portabilidade (LGPD art. 18): dados pessoais do próprio titular. */
export async function exportMyData(ctx: AuthContext) {
  const user = await db.user.findUniqueOrThrow({
    where: { id: ctx.userId },
    select: {
      id: true, name: true, email: true, cpf: true, birthDate: true, phone: true, whatsapp: true, city: true, state: true,
      education: true, profession: true, jobTitle: true, status: true, emailVerifiedAt: true, mfaEnabled: true,
      createdAt: true, lastLoginAt: true,
      memberships: { select: { company: { select: { name: true } }, role: { select: { name: true } }, status: true, createdAt: true } },
      consents: { select: { type: true, version: true, grantedAt: true, revokedAt: true } },
      sessions: { select: { ip: true, userAgent: true, createdAt: true, lastSeenAt: true, revokedAt: true } },
    },
  });
  await audit({ action: "user.data_exported", actorUserId: ctx.userId, entityType: "user", entityId: ctx.userId, ip: ctx.ip, userAgent: ctx.userAgent });
  return { exportedAt: new Date().toISOString(), user };
}

export async function setMarketingConsent(ctx: AuthContext, granted: boolean) {
  const active = await db.consent.findFirst({ where: { userId: ctx.userId, type: "MARKETING_EMAIL", revokedAt: null } });
  if (granted && !active) await db.consent.create({ data: { userId: ctx.userId, type: "MARKETING_EMAIL", version: "2026-12", ip: ctx.ip } });
  if (!granted && active) await db.consent.update({ where: { id: active.id }, data: { revokedAt: new Date() } });
}
