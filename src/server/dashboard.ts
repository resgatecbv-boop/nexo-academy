import { db } from "@/lib/db";
import { assertCan, can, type AuthContext } from "@/lib/rbac/context";

/** Indicadores reais da empresa ativa. Indicadores das próximas etapas não são exibidos até existirem dados. */
export async function companyDashboard(ctx: AuthContext) {
  assertCan(ctx, "dashboard.view");
  const companyId = ctx.companyId!;
  const since30 = new Date(Date.now() - 30 * 24 * 3600_000);
  const since7 = new Date(Date.now() - 7 * 24 * 3600_000);
  const [members, active, pending, suspended, newMembers, activeLast7, customRoles, byRole, recent] = await Promise.all([
    db.membership.count({ where: { companyId } }),
    db.membership.count({ where: { companyId, status: "ACTIVE", user: { status: "ACTIVE" } } }),
    db.membership.count({ where: { companyId, user: { status: "PENDING" } } }),
    db.membership.count({ where: { companyId, status: "SUSPENDED" } }),
    db.membership.count({ where: { companyId, createdAt: { gte: since30 } } }),
    db.membership.count({ where: { companyId, user: { lastLoginAt: { gte: since7 } } } }),
    db.role.count({ where: { companyId } }),
    db.membership.groupBy({ by: ["roleId"], where: { companyId }, _count: { _all: true } }),
    can(ctx, "audit.read")
      ? db.auditLog.findMany({ where: { companyId }, orderBy: { createdAt: "desc" }, take: 8, include: { actor: { select: { name: true } } } })
      : Promise.resolve([]),
  ]);
  const roles = await db.role.findMany({ where: { id: { in: byRole.map((r) => r.roleId) } }, select: { id: true, name: true } });
  const roleCounts = byRole
    .map((r) => ({ name: roles.find((x) => x.id === r.roleId)?.name ?? "—", count: r._count._all }))
    .sort((a, b) => b.count - a.count);

  const platform = can(ctx, "platform.companies.manage")
    ? await Promise.all([
        db.company.count(),
        db.company.count({ where: { status: "ACTIVE" } }),
        db.user.count(),
      ]).then(([companies, activeCompanies, users]) => ({ companies, activeCompanies, users }))
    : null;

  const [published, drafts, enrollActive, enrollCompleted, enrollNew, studied] = await Promise.all([
    db.course.count({ where: { companyId, status: "PUBLISHED", isTemplate: false } }),
    db.course.count({ where: { companyId, status: "DRAFT" } }),
    db.enrollment.count({ where: { companyId, status: "ACTIVE" } }),
    db.enrollment.count({ where: { companyId, status: "COMPLETED" } }),
    db.enrollment.count({ where: { companyId, enrolledAt: { gte: since30 } } }),
    db.enrollment.aggregate({ where: { companyId }, _sum: { secondsStudied: true } }),
  ]);
  const [certs30, certsExpiring] = await Promise.all([
    db.certificate.count({ where: { companyId, issuedAt: { gte: since30 } } }),
    db.certificate.count({ where: { companyId, status: "VALID", expiresAt: { gte: new Date(), lte: new Date(Date.now() + 60 * 86_400_000) } } }),
  ]);
  const learning = { certs30, certsExpiring, published, drafts, enrollActive, enrollCompleted, enrollNew, hoursStudied: Math.floor((studied._sum.secondsStudied ?? 0) / 3600) };

  return { members, active, pending, suspended, newMembers, activeLast7, customRoles, roleCounts, recent, platform, learning };
}
