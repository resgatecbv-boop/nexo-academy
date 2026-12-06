import { createHmac } from "node:crypto";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertCan, type AuthContext } from "@/lib/rbac/context";
import { getSettings } from "./partners";

export const AFF_COOKIE = "nx_aff";

/** Identificador do visitante sem guardar IP: HMAC de IP + navegador + dia. */
export function visitorHash(ip: string | null, ua: string | null, day = new Date().toISOString().slice(0, 10)) {
  const key = process.env.APP_ENCRYPTION_KEY ?? "dev";
  return createHmac("sha256", key).update(`aff|${ip ?? ""}|${ua ?? ""}|${day}`).digest("hex").slice(0, 32);
}

/**
 * Clique em link de afiliado: valida o código, registra o clique (sem repetir o mesmo
 * visitante em 30 min) e devolve para onde redirecionar e por quantos dias guardar o cookie.
 */
export async function recordClick(companyId: string, code: string, courseSlug: string | null, ip: string | null, ua: string | null) {
  const st = await getSettings(companyId);
  const partner = st.affiliatesEnabled ? await db.partner.findUnique({ where: { companyId_affiliateCode: { companyId, affiliateCode: code.toUpperCase() } } }) : null;
  const course = courseSlug ? await db.course.findFirst({ where: { companyId, slug: courseSlug, status: "PUBLISHED" }, select: { id: true, slug: true, affiliateBp: true } }) : null;
  const target = course ? `/cursos/${course.slug}` : "/cursos";
  if (!partner || partner.affiliateStatus !== "APPROVED") return { target, partnerCode: null, days: 0 };
  const vh = visitorHash(ip, ua);
  const recent = await db.affiliateClick.findFirst({ where: { partnerId: partner.id, visitorHash: vh, createdAt: { gt: new Date(Date.now() - 30 * 60_000) } } });
  if (!recent) await db.affiliateClick.create({ data: { partnerId: partner.id, courseId: course?.id ?? null, visitorHash: vh } });
  return { target, partnerCode: partner.affiliateCode, days: st.affiliateCookieDays };
}

/** Atribuição no checkout (último clique). Recusa autoindicação e afiliado não aprovado. */
export async function resolveAffiliate(companyId: string, code: string | null, buyerUserId: string): Promise<{ partnerId: string | null; note: string | null }> {
  if (!code) return { partnerId: null, note: null };
  const st = await getSettings(companyId);
  if (!st.affiliatesEnabled) return { partnerId: null, note: null };
  const p = await db.partner.findUnique({ where: { companyId_affiliateCode: { companyId, affiliateCode: code.toUpperCase() } } });
  if (!p || p.affiliateStatus !== "APPROVED") return { partnerId: null, note: null };
  const since = new Date(Date.now() - st.affiliateCookieDays * 86_400_000);
  if (!(await db.affiliateClick.findFirst({ where: { partnerId: p.id, createdAt: { gt: since } }, select: { id: true } }))) {
    return { partnerId: null, note: "Indicação sem clique registrado no período" };
  }
  if (p.userId === buyerUserId) {
    await audit({ action: "affiliate.self_referral", companyId, actorUserId: buyerUserId, entityType: "partner", entityId: p.id });
    return { partnerId: null, note: "Autoindicação recusada" };
  }
  return { partnerId: p.id, note: null };
}

/** Indicadores de cada afiliado com sinais de possível fraude, para análise humana. */
export async function affiliateReport(ctx: AuthContext) {
  assertCan(ctx, "marketplace.manage");
  const partners = await db.partner.findMany({ where: { companyId: ctx.companyId!, affiliateStatus: { not: null } }, include: { user: { select: { name: true } } } });
  const since = new Date(Date.now() - 90 * 86_400_000);
  return Promise.all(partners.map(async (p) => {
    const [clicks, visitors, paid, refunded, selfRef, burst] = await Promise.all([
      db.affiliateClick.count({ where: { partnerId: p.id, createdAt: { gt: since } } }),
      db.affiliateClick.groupBy({ by: ["visitorHash"], where: { partnerId: p.id, createdAt: { gt: since } } }).then((r) => r.length),
      db.order.count({ where: { affiliateId: p.id, status: "PAID", createdAt: { gt: since } } }),
      db.order.count({ where: { affiliateId: p.id, status: "REFUNDED", createdAt: { gt: since } } }),
      db.auditLog.count({ where: { action: "affiliate.self_referral", entityId: p.id, createdAt: { gt: since } } }),
      db.order.groupBy({ by: ["userId"], where: { affiliateId: p.id, status: { in: ["PAID", "REFUNDED"] }, createdAt: { gt: since } }, _count: true, having: { userId: { _count: { gt: 2 } } } }).then((r) => r.length),
    ]);
    const orders = paid + refunded;
    const flags: string[] = [];
    if (selfRef) flags.push(`${selfRef} tentativa(s) de autoindicação`);
    if (orders >= 3 && refunded / orders >= 0.3) flags.push(`reembolsos em ${Math.round((refunded / orders) * 100)}% das vendas`);
    if (orders >= 5 && visitors > 0 && orders / visitors > 0.5) flags.push("conversão muito acima do normal");
    if (burst) flags.push(`${burst} comprador(es) com mais de 2 pedidos pelo mesmo afiliado`);
    return { partner: p, clicks, visitors, paid, refunded, flags };
  }));
}
