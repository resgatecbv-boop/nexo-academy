import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { allocateDiscount } from "@/lib/money";
import { splitItem, type SplitEntry } from "./split";
import { getSettings } from "./partners";

type Tx = Prisma.TransactionClient;

/**
 * Registra a divisão de um pedido pago (chamado dentro da transação do pagamento aprovado).
 * Idempotente: se o pedido já tem lançamentos, não faz nada.
 */
export async function createCommissions(tx: Tx, orderId: string) {
  if (await tx.commission.findFirst({ where: { orderId }, select: { id: true } })) return;
  const order = await tx.order.findUniqueOrThrow({
    where: { id: orderId },
    include: {
      affiliate: true,
      items: {
        include: {
          course: { include: { seller: true, coproducers: { include: { partner: true } } } },
          mentorshipPackage: { include: { mentor: true } },
          mentorshipGroup: { include: { mentor: true } },
        },
      },
    },
  });
  const st = await (async () => {
    const s = await tx.marketplaceSettings.findUnique({ where: { companyId: order.companyId } });
    return s ?? (await getSettings(order.companyId));
  })();
  const bases = order.items.map((i) => i.unitCents * i.quantity - i.discountCents);
  const fees = allocateDiscount(bases, Math.min(order.feeCents, bases.reduce((s, v) => s + v, 0)));
  const availableAt = new Date(Date.now() + st.releaseDays * 86_400_000);
  const affiliate = order.affiliate && order.affiliate.affiliateStatus === "APPROVED" ? order.affiliate : null;

  const rows: Prisma.CommissionCreateManyInput[] = [];
  for (const [k, it] of order.items.entries()) {
    if (bases[k] <= 0) continue;
    let seller: { partnerId: string; shareBp: number | null } | null = null;
    let coproducers: { partnerId: string; shareBp: number }[] = [];
    if (it.course?.seller) {
      seller = { partnerId: it.course.seller.id, shareBp: it.course.seller.sellerShareBp };
      coproducers = it.course.coproducers.map((c) => ({ partnerId: c.partnerId, shareBp: c.shareBp }));
    } else {
      // Mentorias vendidas pelo próprio mentor quando ele tem cadastro de vendedor aprovado.
      const mentorUserId = it.mentorshipPackage?.mentor.userId ?? it.mentorshipGroup?.mentor.userId;
      if (mentorUserId) {
        const p = await tx.partner.findUnique({ where: { companyId_userId: { companyId: order.companyId, userId: mentorUserId } } });
        if (p?.sellerStatus === "APPROVED") seller = { partnerId: p.id, shareBp: p.sellerShareBp };
      }
    }
    const affBp = affiliate && it.course?.affiliateBp ? it.course.affiliateBp : null;
    const entries: SplitEntry[] = splitItem({
      baseCents: bases[k], feeCents: fees[k], policy: st.feePolicy, platformShareBp: st.platformShareBp,
      seller, coproducers, affiliate: affBp && affiliate ? { partnerId: affiliate.id, shareBp: affBp } : null,
    });
    for (const e of entries) {
      rows.push({
        companyId: order.companyId, orderId, orderItemId: it.id, role: e.role, partnerId: e.partnerId,
        baseCents: bases[k], feeCents: e.feeCents, shareBp: e.shareBp, amountCents: e.amountCents,
        status: e.role === "PLATFORM" ? "AVAILABLE" : "PENDING", availableAt: e.role === "PLATFORM" ? new Date() : availableAt,
      });
    }
  }
  if (rows.length) await tx.commission.createMany({ data: rows });
}

/**
 * Reembolso ou chargeback: lançamentos ainda não repassados são estornados; os já
 * repassados (ou em repasse) geram um ajuste negativo, descontado do próximo repasse.
 */
export async function reverseCommissions(tx: Tx, orderId: string) {
  const rows = await tx.commission.findMany({ where: { orderId, adjustsId: null, status: { not: "REVERSED" } }, include: { payout: true } });
  const now = new Date();
  for (const c of rows) {
    const inPayout = c.status === "PAID" || (c.payout && c.payout.status !== "FAILED" && c.payout.status !== "CANCELLED");
    if (!inPayout || c.role === "PLATFORM") {
      await tx.commission.update({ where: { id: c.id }, data: { status: "REVERSED", reversedAt: now, payoutId: null } });
    } else if (c.amountCents !== 0) {
      await tx.commission.create({
        data: { companyId: c.companyId, orderId, orderItemId: c.orderItemId, role: c.role, partnerId: c.partnerId, baseCents: c.baseCents, shareBp: c.shareBp, amountCents: -c.amountCents, status: "AVAILABLE", availableAt: now, adjustsId: c.id },
      });
    }
  }
}

/** Libera para repasse os lançamentos cujo prazo de garantia terminou (worker). */
export async function releaseCommissions(partnerId?: string) {
  const r = await db.commission.updateMany({ where: { status: "PENDING", availableAt: { lte: new Date() }, ...(partnerId ? { partnerId } : {}) }, data: { status: "AVAILABLE" } });
  return r.count;
}

export async function partnerBalance(partnerId: string) {
  await releaseCommissions(partnerId);
  const [pending, available, inPayout, paid, reversed] = await Promise.all([
    db.commission.aggregate({ where: { partnerId, status: "PENDING" }, _sum: { amountCents: true } }),
    db.commission.aggregate({ where: { partnerId, status: "AVAILABLE", payoutId: null }, _sum: { amountCents: true } }),
    db.commission.aggregate({ where: { partnerId, status: "AVAILABLE", payout: { status: { in: ["REQUESTED", "PROCESSING"] } } }, _sum: { amountCents: true } }),
    db.commission.aggregate({ where: { partnerId, status: "PAID" }, _sum: { amountCents: true } }),
    db.commission.aggregate({ where: { partnerId, status: "REVERSED" }, _sum: { amountCents: true } }),
  ]);
  return {
    pending: pending._sum.amountCents ?? 0, available: available._sum.amountCents ?? 0, inPayout: inPayout._sum.amountCents ?? 0,
    paid: paid._sum.amountCents ?? 0, reversed: reversed._sum.amountCents ?? 0,
  };
}
