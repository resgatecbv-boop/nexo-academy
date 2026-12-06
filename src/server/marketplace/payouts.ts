import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { conflict, forbidden, invalid, notFound } from "@/lib/errors";
import { assertCan, type AuthContext } from "@/lib/rbac/context";
import { getPayoutProvider } from "@/lib/payouts";
import { formatCurrency } from "@/lib/format";
import { getSettings, myPartner } from "./partners";
import { partnerBalance, releaseCommissions } from "./ledger";

export const PAYOUT_STATUS = { REQUESTED: "Solicitado", PROCESSING: "Em processamento", PAID: "Pago", FAILED: "Falhou", CANCELLED: "Cancelado" } as const;
export const COMMISSION_STATUS = { PENDING: "Em garantia", AVAILABLE: "Disponível", PAID: "Repassado", REVERSED: "Estornado" } as const;
export const COMMISSION_ROLE = { SELLER: "Vendedor", COPRODUCER: "Coprodutor", AFFILIATE: "Afiliado", PLATFORM: "Plataforma" } as const;

/** O parceiro pede o repasse do saldo disponível. */
export async function requestPayout(ctx: AuthContext) {
  const p = await myPartner(ctx);
  if (!p) throw forbidden();
  if (p.sellerStatus !== "APPROVED" && p.affiliateStatus !== "APPROVED") throw forbidden("Cadastro não aprovado ou suspenso.");
  if (p.payoutStatus !== "ACTIVE") throw invalid("Conecte sua conta de recebimento antes de pedir o repasse.");
  const st = await getSettings(p.companyId);
  await releaseCommissions(p.id);
  const payout = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Partner" WHERE id = ${p.id} FOR UPDATE`;
    if (await tx.payout.findFirst({ where: { partnerId: p.id, status: { in: ["REQUESTED", "PROCESSING"] } } })) throw conflict("Já existe um repasse em andamento.");
    const entries = await tx.commission.findMany({ where: { partnerId: p.id, status: "AVAILABLE", payoutId: null }, select: { id: true, amountCents: true } });
    const total = entries.reduce((s, e) => s + e.amountCents, 0);
    if (total <= 0) throw invalid("Não há saldo disponível para repasse.");
    if (total < st.minPayoutCents) throw invalid(`O repasse mínimo é ${formatCurrency(st.minPayoutCents)}.`);
    const po = await tx.payout.create({ data: { companyId: p.companyId, partnerId: p.id, amountCents: total } });
    await tx.commission.updateMany({ where: { id: { in: entries.map((e) => e.id) } }, data: { payoutId: po.id } });
    await audit({ action: "payout.requested", companyId: p.companyId, actorUserId: ctx.userId, entityType: "payout", entityId: po.id, metadata: { amount: total } }, tx);
    return po;
  });
  return payout;
}

const manualSchema = z.object({ transferRef: z.string().trim().min(4, "Informe o identificador da transferência ou do comprovante.").max(200) });

/**
 * A equipe financeira processa o repasse: pelo provedor configurado (conta do parceiro)
 * ou registrando uma transferência feita no painel do provedor (modo manual).
 */
export async function processPayout(ctx: AuthContext, id: string, mode: "provider" | "manual", input: unknown = {}) {
  assertCan(ctx, "finance.manage");
  const po = await db.payout.findFirst({ where: { id, companyId: ctx.companyId! }, include: { partner: true } });
  if (!po) throw notFound("Repasse não encontrado.");
  const claimed = await db.payout.updateMany({ where: { id, status: "REQUESTED" }, data: { status: "PROCESSING" } });
  if (!claimed.count) throw conflict("Este repasse já foi processado.");
  let ref: string, provider: string | null = null;
  try {
    if (mode === "manual") {
      ref = manualSchema.parse(input).transferRef;
    } else {
      const prov = getPayoutProvider();
      if (!prov) throw invalid("Nenhum provedor de repasses configurado. Use o registro manual.");
      if (!po.partner.payoutAccountId || po.partner.payoutProvider !== prov.name) throw invalid("A conta de recebimento do parceiro não está neste provedor.");
      ref = (await prov.transfer(po.partner.payoutAccountId, po.amountCents, `payout-${po.id}`)).ref;
      provider = prov.name;
    }
  } catch (e) {
    await db.payout.update({ where: { id }, data: { status: "REQUESTED" } });
    throw e;
  }
  await db.$transaction(async (tx) => {
    await tx.payout.update({ where: { id }, data: { status: "PAID", method: mode, provider, transferRef: ref, processedAt: new Date(), processedById: ctx.userId } });
    await tx.commission.updateMany({ where: { payoutId: id }, data: { status: "PAID" } });
    await audit({ action: "payout.paid", companyId: po.companyId, actorUserId: ctx.userId, entityType: "payout", entityId: id, metadata: { amount: po.amountCents, mode, ref }, ip: ctx.ip, userAgent: ctx.userAgent }, tx);
  });
}

/** Recusa/cancela: os lançamentos voltam ao saldo disponível. */
export async function cancelPayout(ctx: AuthContext, id: string, reason: string) {
  assertCan(ctx, "finance.manage");
  if (reason.trim().length < 4) throw invalid("Informe o motivo.");
  const po = await db.payout.findFirst({ where: { id, companyId: ctx.companyId!, status: "REQUESTED" } });
  if (!po) throw invalid("Só repasses solicitados podem ser cancelados.");
  await db.$transaction(async (tx) => {
    await tx.commission.updateMany({ where: { payoutId: id }, data: { payoutId: null } });
    await tx.payout.update({ where: { id }, data: { status: "CANCELLED", failureReason: reason.trim(), processedAt: new Date(), processedById: ctx.userId } });
    await audit({ action: "payout.cancelled", companyId: po.companyId, actorUserId: ctx.userId, entityType: "payout", entityId: id, metadata: { reason } }, tx);
  });
}

export async function listPayouts(ctx: AuthContext, status?: string) {
  assertCan(ctx, "finance.read");
  return db.payout.findMany({
    where: { companyId: ctx.companyId!, ...(status && status in PAYOUT_STATUS ? { status: status as keyof typeof PAYOUT_STATUS } : {}) },
    orderBy: { requestedAt: "desc" }, take: 100, include: { partner: { include: { user: { select: { name: true } } } } },
  });
}

/** Resumo financeiro do marketplace para a administração. */
export async function ledgerSummary(ctx: AuthContext) {
  assertCan(ctx, "finance.read");
  const companyId = ctx.companyId!;
  await releaseCommissions();
  const by = await db.commission.groupBy({ by: ["role", "status"], where: { companyId }, _sum: { amountCents: true, feeCents: true } });
  const sum = (f: (r: (typeof by)[number]) => boolean) => by.filter(f).reduce((s, r) => s + (r._sum.amountCents ?? 0), 0);
  return {
    platform: sum((r) => r.role === "PLATFORM" && r.status !== "REVERSED"),
    partnersPending: sum((r) => r.role !== "PLATFORM" && r.status === "PENDING"),
    partnersAvailable: sum((r) => r.role !== "PLATFORM" && r.status === "AVAILABLE"),
    partnersPaid: sum((r) => r.role !== "PLATFORM" && r.status === "PAID"),
    reversed: sum((r) => r.status === "REVERSED"),
    fees: (await db.order.aggregate({ where: { companyId, status: "PAID" }, _sum: { feeCents: true } }))._sum.feeCents ?? 0,
  };
}

// ───────────── painéis do parceiro

export async function partnerStatement(ctx: AuthContext, opts: { role?: "SELLER" | "AFFILIATE" | "COPRODUCER"; take?: number } = {}) {
  const p = await myPartner(ctx);
  if (!p) return null;
  const where: Prisma.CommissionWhereInput = { partnerId: p.id, ...(opts.role ? { role: opts.role } : {}) };
  const balance = await partnerBalance(p.id); // libera os lançamentos vencidos antes de listar
  const [entries, payouts] = await Promise.all([
    db.commission.findMany({ where, orderBy: { createdAt: "desc" }, take: opts.take ?? 50, include: { order: { select: { number: true, status: true, createdAt: true } }, orderItem: { select: { title: true } } } }),
    db.payout.findMany({ where: { partnerId: p.id }, orderBy: { requestedAt: "desc" }, take: 20 }),
  ]);
  return { partner: p, balance, entries, payouts, payoutProvider: getPayoutProvider()?.label ?? null };
}

/** Indicadores do vendedor: apenas os próprios produtos e lançamentos. */
export async function sellerDashboard(ctx: AuthContext) {
  const p = await myPartner(ctx);
  if (!p || !p.sellerStatus) return null;
  const courses = await db.course.findMany({ where: { sellerId: p.id }, select: { id: true, title: true, status: true, _count: { select: { enrollments: true } } } });
  const roles: ("SELLER" | "COPRODUCER")[] = ["SELLER", "COPRODUCER"];
  const [gross, refunds, perItem] = await Promise.all([
    db.commission.aggregate({ where: { partnerId: p.id, role: { in: roles }, adjustsId: null }, _sum: { baseCents: true, amountCents: true }, _count: true }),
    db.commission.aggregate({ where: { partnerId: p.id, role: { in: roles }, OR: [{ status: "REVERSED" }, { adjustsId: { not: null } }] }, _sum: { amountCents: true }, _count: true }),
    db.commission.groupBy({ by: ["orderItemId"], where: { partnerId: p.id, role: { in: roles }, adjustsId: null, status: { not: "REVERSED" } }, _sum: { baseCents: true, amountCents: true } }),
  ]);
  const items = await db.orderItem.findMany({ where: { id: { in: perItem.map((r) => r.orderItemId!).filter(Boolean) } }, select: { id: true, title: true, courseId: true, mentorshipPackageId: true, mentorshipGroupId: true } });
  const byProduct = new Map<string, { title: string; sales: number; gross: number; net: number }>();
  for (const r of perItem) {
    const it = items.find((i) => i.id === r.orderItemId);
    if (!it) continue;
    const key = it.courseId ?? it.mentorshipPackageId ?? it.mentorshipGroupId ?? it.title;
    const cur = byProduct.get(key) ?? { title: it.title, sales: 0, gross: 0, net: 0 };
    cur.sales++; cur.gross += r._sum.baseCents ?? 0; cur.net += r._sum.amountCents ?? 0;
    byProduct.set(key, cur);
  }
  return {
    courses, published: courses.filter((c) => c.status === "PUBLISHED").length, students: courses.reduce((s, c) => s + c._count.enrollments, 0),
    sales: gross._count, gross: gross._sum.baseCents ?? 0, net: gross._sum.amountCents ?? 0,
    refunds: refunds._count, refundedCents: Math.abs(refunds._sum.amountCents ?? 0),
    products: [...byProduct.values()].sort((a, b) => b.gross - a.gross),
  };
}

export async function affiliateDashboard(ctx: AuthContext) {
  const p = await myPartner(ctx);
  if (!p || !p.affiliateStatus) return null;
  const since = new Date(Date.now() - 30 * 86_400_000);
  const [products, clicks30, clicksAll, paid, refunded] = await Promise.all([
    db.course.findMany({ where: { companyId: p.companyId, status: "PUBLISHED", affiliateBp: { gt: 0 } }, orderBy: { title: "asc" }, select: { id: true, title: true, slug: true, priceCents: true, promoPriceCents: true, affiliateBp: true } }),
    db.affiliateClick.count({ where: { partnerId: p.id, createdAt: { gt: since } } }),
    db.affiliateClick.count({ where: { partnerId: p.id } }),
    db.order.count({ where: { affiliateId: p.id, status: "PAID" } }),
    db.order.count({ where: { affiliateId: p.id, status: "REFUNDED" } }),
  ]);
  return { products, clicks30, clicksAll, paid, refunded, conversion: clicksAll ? paid / clicksAll : null };
}

/** CSV do extrato do parceiro (somente os próprios lançamentos). */
export async function statementCsv(ctx: AuthContext) {
  const p = await myPartner(ctx);
  if (!p) throw forbidden();
  const rows = await db.commission.findMany({ where: { partnerId: p.id }, orderBy: { createdAt: "asc" }, include: { order: { select: { number: true } }, orderItem: { select: { title: true } }, payout: { select: { transferRef: true } } } });
  const esc = (v: unknown) => { const s = String(v ?? ""); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const money = (c: number) => (c / 100).toFixed(2).replace(".", ",");
  const head = ["Data", "Pedido", "Produto", "Papel", "Valor do item", "Percentual", "Tarifas", "Valor", "Situação", "Liberação", "Repasse"];
  const lines = rows.map((r) => [
    r.createdAt.toISOString().slice(0, 10), r.order.number, r.orderItem?.title ?? "", COMMISSION_ROLE[r.role] + (r.adjustsId ? " (ajuste de estorno)" : ""),
    money(r.baseCents), `${(r.shareBp / 100).toFixed(2).replace(".", ",")}%`, money(r.feeCents), money(r.amountCents), COMMISSION_STATUS[r.status], r.availableAt.toISOString().slice(0, 10), r.payout?.transferRef ?? "",
  ].map(esc).join(";"));
  return "﻿" + [head.join(";"), ...lines].join("\r\n");
}
