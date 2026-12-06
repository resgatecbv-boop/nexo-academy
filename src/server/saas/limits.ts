import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";

type Tx = Prisma.TransactionClient;

/** Cargos cujas permissões são só de aprendizagem contam como "alunos" no plano. */
const LEARNER_PERMS = new Set(["learning.self", "corporate.self", "affiliate.self"]);
export const isLearnerRole = (permissions: string[]) => permissions.length > 0 && permissions.every((p) => LEARNER_PERMS.has(p));

export type LimitKind = "students" | "courses" | "storage" | "ai";

export const LIMIT_LABEL: Record<LimitKind, string> = {
  students: "alunos",
  courses: "cursos",
  storage: "armazenamento",
  ai: "uso de IA no mês",
};

export async function companySubscription(companyId: string, tx: Tx | typeof db = db) {
  return tx.companySubscription.findUnique({ where: { companyId }, include: { plan: true } });
}

async function learnerRoleIds(companyId: string, tx: Tx | typeof db = db) {
  const roles = await tx.role.findMany({ where: { OR: [{ companyId: null }, { companyId }] }, select: { id: true, permissions: true } });
  return roles.filter((r) => isLearnerRole(r.permissions)).map((r) => r.id);
}

const monthStart = (now = new Date()) => new Date(now.getFullYear(), now.getMonth(), 1);

/** Consumo real da empresa (contado no banco, sem estimativas). */
export async function companyUsage(companyId: string, tx: Tx | typeof db = db) {
  const roleIds = await learnerRoleIds(companyId, tx);
  const [students, courses, storage, ai] = await Promise.all([
    tx.membership.count({ where: { companyId, status: "ACTIVE", roleId: { in: roleIds } } }),
    tx.course.count({ where: { companyId, isTemplate: false, status: { not: "ARCHIVED" } } }),
    // Durante o envio vale o tamanho declarado; depois, o tamanho real.
    tx.$queryRaw<{ total: bigint | null }[]>`SELECT SUM(GREATEST("sizeBytes", "expectedBytes"))::bigint AS total FROM "MediaAsset" WHERE "companyId" = ${companyId} AND status <> 'FAILED'`,
    tx.aiUsage.aggregate({ where: { companyId, createdAt: { gte: monthStart() } }, _sum: { inputTokens: true, outputTokens: true } }),
  ]);
  const storageBytes = Number(storage[0]?.total ?? 0n);
  return { students, courses, storageBytes, aiTokens: (ai._sum.inputTokens ?? 0) + (ai._sum.outputTokens ?? 0) };
}

export function planLimit(plan: { maxStudents: number | null; maxCourses: number | null; storageMb: number | null; aiTokensMonthly: number | null }, kind: LimitKind) {
  if (kind === "students") return plan.maxStudents;
  if (kind === "courses") return plan.maxCourses;
  if (kind === "storage") return plan.storageMb === null ? null : plan.storageMb * 1024 * 1024;
  return plan.aiTokensMonthly;
}

/**
 * Confere o limite do plano antes de criar algo. Empresa sem assinatura (uso interno) não tem limites.
 * Com transação, trava por empresa+recurso para evitar que duas criações simultâneas passem do limite.
 */
export async function assertLimit(companyId: string, kind: LimitKind, add = 1, tx?: Tx) {
  const c = tx ?? db;
  const sub = await companySubscription(companyId, c);
  if (!sub) return;
  if (sub.status === "CANCELLED") throw new AppError("FORBIDDEN", "A assinatura desta empresa na plataforma está cancelada. Fale com a administração da plataforma.");
  const limit = planLimit(sub.plan, kind);
  if (limit === null) return;
  if (tx) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`limit:${companyId}:${kind}`}))`;
  const u = await companyUsage(companyId, c);
  const used = kind === "students" ? u.students : kind === "courses" ? u.courses : kind === "storage" ? u.storageBytes : u.aiTokens;
  if (used + add > limit) {
    const shown = kind === "storage" ? `${Math.round(limit / 1024 / 1024).toLocaleString("pt-BR")} MB` : limit.toLocaleString("pt-BR");
    throw new AppError("FORBIDDEN", `Limite do plano ${sub.plan.name} atingido: até ${shown} de ${LIMIT_LABEL[kind]}. Peça a troca de plano em "Meu plano".`);
  }
}
