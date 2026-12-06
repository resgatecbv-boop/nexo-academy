import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { assertCan, can, type AuthContext } from "@/lib/rbac/context";

export async function listAudit(ctx: AuthContext, opts: { action?: string; q?: string; page?: number; scope?: "company" | "all" }) {
  assertCan(ctx, "audit.read");
  const all = opts.scope === "all" && can(ctx, "platform.companies.manage");
  const page = Math.max(1, Math.floor(opts.page ?? 1));
  const where: Prisma.AuditLogWhereInput = {
    ...(all ? {} : { companyId: ctx.companyId }),
    ...(opts.action ? { action: { startsWith: opts.action } } : {}),
    ...(opts.q ? { actor: { OR: [{ name: { contains: opts.q, mode: "insensitive" } }, { email: { contains: opts.q.toLowerCase() } }] } } : {}),
  };
  const [total, rows] = await db.$transaction([
    db.auditLog.count({ where }),
    db.auditLog.findMany({
      where, orderBy: { createdAt: "desc" }, skip: (page - 1) * 30, take: 30,
      include: { actor: { select: { name: true, email: true } }, company: { select: { name: true } } },
    }),
  ]);
  return { total, page, pageSize: 30, rows, all };
}
