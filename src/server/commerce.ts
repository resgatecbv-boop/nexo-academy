import { applySubscriptionCharge, applySubscriptionState } from "@/server/subscriptions";
import { coursePrice } from "@/lib/price";
import { accessEnded, CURRENT, currentKey, isFinished, openNewEdition } from "@/server/enrollments";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { notify } from "@/server/notifications";
import { conflict, forbidden, invalid, notFound } from "@/lib/errors";
import { assertCan, can, type AuthContext } from "@/lib/rbac/context";
import { getPaymentProvider, PaymentConfigError, providerByName, type PaymentProvider, type ProviderPayment } from "@/lib/payments";
import { rateLimit } from "@/lib/ratelimit";
import { slugify } from "@/server/courses";
import { allocateDiscount } from "@/lib/money";
import { createCommissions, reverseCommissions } from "@/server/marketplace/ledger";
import { resolveAffiliate } from "@/server/marketplace/affiliates";
import { grantCreditsForOrder, revokeCreditsForOrder } from "@/server/mentorship/bookings";
import { addMember, removeMembersForOrder } from "@/server/mentorship/groups";
import { grantLicensesForOrder, revokeLicensesForOrder } from "@/server/corporate/licenses";
import { orgAccess, assertOrgWide } from "@/server/corporate/orgs";

type Tx = Prisma.TransactionClient;
const now = () => new Date();

export { coursePrice };

// ============================================================ vitrine pública

const sellableCourse = (companyId: string): Prisma.CourseWhereInput => ({
  companyId, status: "PUBLISHED", isTemplate: false,
  OR: [{ publishAt: null }, { publishAt: { lte: now() } }],
});

export async function storefront(companyId: string, opts: { q?: string; category?: string } = {}) {
  const where: Prisma.CourseWhereInput = {
    ...sellableCourse(companyId),
    ...(opts.q ? { title: { contains: opts.q, mode: "insensitive" } } : {}),
    ...(opts.category ? { category: { slug: opts.category } } : {}),
  };
  const [courses, combos, categories] = await Promise.all([
    db.course.findMany({ where, orderBy: { title: "asc" }, include: { category: { select: { name: true, slug: true } }, owner: { select: { name: true } }, _count: { select: { lessons: true } } } }),
    opts.q || opts.category ? Promise.resolve([]) : db.combo.findMany({ where: { companyId, status: "ACTIVE" }, include: { courses: { include: { course: { select: { id: true, title: true, priceCents: true, promoPriceCents: true, status: true, coverKey: true, coverVersion: true } } } } } }),
    db.category.findMany({ where: { companyId, courses: { some: sellableCourse(companyId) } }, orderBy: { position: "asc" }, select: { name: true, slug: true } }),
  ]);
  return { courses, combos: combos.map((c) => ({ ...c, courses: c.courses.filter((x) => x.course.status === "PUBLISHED") })), categories };
}

export async function salesPage(companyId: string, slug: string) {
  const course = await db.course.findFirst({
    where: { ...sellableCourse(companyId), slug },
    include: {
      category: { select: { name: true } }, owner: { select: { name: true } },
      instructors: { include: { user: { select: { name: true } } } },
      modules: { orderBy: { position: "asc" }, include: { lessons: { orderBy: { position: "asc" }, select: { id: true, title: true, durationMinutes: true, isPreview: true } } } },
    },
  });
  if (!course) throw notFound("Curso não encontrado.");
  return course;
}

export async function comboPage(companyId: string, slug: string) {
  const combo = await db.combo.findFirst({
    where: { companyId, slug, status: "ACTIVE" },
    include: { courses: { include: { course: { select: { id: true, title: true, slug: true, subtitle: true, priceCents: true, promoPriceCents: true, workloadMinutes: true, status: true } } } } },
  });
  if (!combo) throw notFound("Combo não encontrado.");
  return { ...combo, courses: combo.courses.filter((c) => c.course.status === "PUBLISHED") };
}

/** Cursos aos quais o usuário já tem acesso válido. */
async function activeCourseIds(userId: string, courseIds: string[]) {
  const rows = await db.enrollment.findMany({ where: { userId, ...CURRENT, courseId: { in: courseIds }, status: { in: ["ACTIVE", "COMPLETED"] }, OR: [{ expiresAt: null }, { expiresAt: { gt: now() } }] }, select: { courseId: true, status: true } });
  // "studying": ainda em andamento. Quem já concluiu pode comprar de novo para refazer.
  return { all: new Set(rows.map((r) => r.courseId)), studying: new Set(rows.filter((r) => r.status === "ACTIVE").map((r) => r.courseId)) };
}

export async function hasAccess(userId: string, courseId: string) {
  return (await activeCourseIds(userId, [courseId])).all.has(courseId);
}

/** Tem acesso e já concluiu: a página do curso oferece refazer. */
export async function hasCompleted(userId: string, courseId: string) {
  const e = await db.enrollment.findUnique({ where: currentKey(userId, courseId) });
  return !!e && isFinished(e);
}

// ============================================================ carrinho

function buyer(ctx: AuthContext) {
  if (!ctx.companyId) throw forbidden("Selecione uma empresa.");
  if (!can(ctx, "learning.self")) throw forbidden("Sua conta não pode fazer compras nesta empresa.");
  return ctx.companyId;
}

export async function addToCart(ctx: AuthContext, input: { courseId?: string; comboId?: string; packageId?: string; groupId?: string; bumpOf?: string }) {
  const companyId = buyer(ctx);
  if (input.courseId) {
    const c = await db.course.findFirst({ where: { ...sellableCourse(companyId), id: input.courseId } });
    if (!c) throw notFound("Curso indisponível para compra.");
    const price = coursePrice(c);
    if (price === null) throw invalid("O preço deste curso ainda não foi definido. Fale com a escola.");
    if (price <= 0) throw invalid("Este curso é gratuito: use o botão de inscrição.");
    if (c.closeAt && c.closeAt < now()) throw invalid("As matrículas deste curso estão encerradas.");
    if ((await activeCourseIds(ctx.userId, [c.id])).studying.has(c.id)) throw conflict("Você já tem acesso a este curso.");
    let bumpOfCourseId: string | null = null;
    if (input.bumpOf) {
      // Oferta extra: só vale com o curso principal no carrinho e enquanto a oferta estiver configurada.
      const parent = await db.cartItem.findFirst({ where: { userId: ctx.userId, companyId, courseId: input.bumpOf }, select: { course: { select: { bumpCourseId: true, bumpPriceCents: true } } } });
      if (!parent?.course || parent.course.bumpCourseId !== c.id || parent.course.bumpPriceCents == null) throw invalid("Esta oferta não está mais disponível.");
      bumpOfCourseId = input.bumpOf;
    }
    await db.cartItem.upsert({ where: { userId_companyId_courseId: { userId: ctx.userId, companyId, courseId: c.id } }, create: { userId: ctx.userId, companyId, courseId: c.id, bumpOfCourseId }, update: { bumpOfCourseId } });
  } else if (input.comboId) {
    const k = await db.combo.findFirst({ where: { id: input.comboId, companyId, status: "ACTIVE" } });
    if (!k) throw notFound("Combo indisponível.");
    await db.cartItem.upsert({ where: { userId_companyId_comboId: { userId: ctx.userId, companyId, comboId: k.id } }, create: { userId: ctx.userId, companyId, comboId: k.id }, update: {} });
  } else if (input.packageId) {
    const p = await db.mentorshipPackage.findFirst({ where: { id: input.packageId, companyId, active: true, mentor: { status: "ACTIVE" } }, include: { mentor: true } });
    if (!p) throw notFound("Pacote de mentoria indisponível.");
    if (p.priceCents <= 0) throw invalid("Este pacote é gratuito: use o botão de resgatar.");
    if (p.mentor.userId === ctx.userId) throw invalid("Você não pode comprar sessões consigo mesmo.");
    await db.cartItem.upsert({ where: { userId_companyId_mentorshipPackageId: { userId: ctx.userId, companyId, mentorshipPackageId: p.id } }, create: { userId: ctx.userId, companyId, mentorshipPackageId: p.id }, update: {} });
  } else if (input.groupId) {
    const g = await db.mentorshipGroup.findFirst({ where: { id: input.groupId, companyId, status: "OPEN" }, include: { mentor: true, _count: { select: { members: { where: { status: "ACTIVE" } } } } } });
    if (!g) throw notFound("Grupo de mentoria indisponível.");
    if (g.priceCents <= 0) throw invalid("Este grupo é gratuito: use o botão de participar.");
    if (g._count.members >= g.capacity) throw conflict("As vagas deste grupo estão esgotadas.");
    if (await db.groupMember.findFirst({ where: { groupId: g.id, userId: ctx.userId, status: "ACTIVE" } })) throw conflict("Você já participa deste grupo.");
    await db.cartItem.upsert({ where: { userId_companyId_mentorshipGroupId: { userId: ctx.userId, companyId, mentorshipGroupId: g.id } }, create: { userId: ctx.userId, companyId, mentorshipGroupId: g.id }, update: {} });
  } else throw invalid("Item inválido.");
}

export async function removeFromCart(ctx: AuthContext, itemId: string) {
  const item = await db.cartItem.findFirst({ where: { id: itemId, userId: ctx.userId }, select: { courseId: true, companyId: true } });
  if (!item) return;
  await db.cartItem.deleteMany({ where: { id: itemId, userId: ctx.userId } });
  // Sem o curso principal, a oferta extra dele sai junto (o preço especial dependia dele).
  if (item.courseId) await db.cartItem.deleteMany({ where: { userId: ctx.userId, companyId: item.companyId, bumpOfCourseId: item.courseId } });
}

export async function cartCount(ctx: AuthContext) {
  if (!ctx.companyId) return 0;
  return db.cartItem.count({ where: { userId: ctx.userId, companyId: ctx.companyId } });
}

type Line = { cartItemId: string; courseId: string | null; comboId: string | null; packageId: string | null; groupId: string | null; kind: "course" | "combo" | "package" | "group"; title: string; unitCents: number; listCents: number; courseIds: string[]; problem: string | null; slug: string };

/** Monta as linhas do carrinho com preços atuais e eventuais impedimentos. */
async function cartLines(ctx: AuthContext): Promise<Line[]> {
  const companyId = buyer(ctx);
  const items = await db.cartItem.findMany({
    where: { userId: ctx.userId, companyId }, orderBy: { createdAt: "asc" },
    include: {
      course: true, combo: { include: { courses: { include: { course: true } } } },
      mentorshipPackage: { include: { mentor: { include: { user: { select: { name: true } } } } } },
      mentorshipGroup: { include: { mentor: { include: { user: { select: { name: true } } } }, _count: { select: { members: { where: { status: "ACTIVE" } } } } } },
    },
  });
  const memberOf = new Set((await db.groupMember.findMany({ where: { userId: ctx.userId, status: "ACTIVE", groupId: { in: items.flatMap((i) => (i.mentorshipGroupId ? [i.mentorshipGroupId] : [])) } }, select: { groupId: true } })).map((m) => m.groupId));
  const allIds = items.flatMap((i) => (i.course ? [i.course.id] : i.combo?.courses.map((c) => c.courseId) ?? []));
  const owned = await activeCourseIds(ctx.userId, allIds);
  const t = now();
  const none = { courseId: null, comboId: null, packageId: null, groupId: null };
  const inCart = new Map(items.flatMap((i) => (i.course ? [[i.course.id, i.course] as const] : [])));
  return items.map((i): Line => {
    if (i.mentorshipPackage) {
      const p = i.mentorshipPackage;
      return {
        ...none, cartItemId: i.id, packageId: p.id, kind: "package", title: `Mentoria com ${p.mentor.user.name}: ${p.title} (${p.sessions} ${p.sessions > 1 ? "sessões" : "sessão"})`,
        slug: `/mentorias/${p.mentorId}`, unitCents: p.priceCents, listCents: p.priceCents, courseIds: [],
        problem: !p.active || p.mentor.status !== "ACTIVE" ? "Pacote indisponível" : p.priceCents <= 0 ? "Pacote gratuito" : null,
      };
    }
    if (i.mentorshipGroup) {
      const g = i.mentorshipGroup;
      return {
        ...none, cartItemId: i.id, groupId: g.id, kind: "group", title: `Mentoria em grupo: ${g.title}`,
        slug: `/mentorias/grupos/${g.id}`, unitCents: g.priceCents, listCents: g.priceCents, courseIds: [],
        problem: g.status !== "OPEN" ? "Inscrições encerradas" : g._count.members >= g.capacity ? "Vagas esgotadas" : memberOf.has(g.id) ? "Você já participa" : null,
      };
    }
    if (i.course) {
      const c = i.course;
      const price = coursePrice(c);
      const ok = c.status === "PUBLISHED" && !c.isTemplate && c.companyId === companyId && (!c.publishAt || c.publishAt <= t);
      const parent = i.bumpOfCourseId ? inCart.get(i.bumpOfCourseId) : undefined;
      const bump = parent && parent.bumpCourseId === c.id && parent.bumpPriceCents != null && parent.bumpPriceCents > 0 && price !== null && parent.bumpPriceCents < price ? parent.bumpPriceCents : null;
      return {
        ...none, kind: "course", cartItemId: i.id, courseId: c.id, title: bump ? `${c.title} (oferta especial)` : c.title, slug: `/cursos/${c.slug}`,
        unitCents: bump ?? price ?? 0, listCents: c.priceCents ?? 0, courseIds: [c.id],
        problem: !ok ? "Curso indisponível" : c.closeAt && c.closeAt < t ? "Matrículas encerradas" : owned.studying.has(c.id) ? "Você já tem acesso" : price === null ? "Preço a definir" : price <= 0 ? "Curso gratuito" : null,
      };
    }
    const k = i.combo!;
    const ids = k.courses.filter((c) => c.course.status === "PUBLISHED").map((c) => c.courseId);
    const list = k.courses.filter((c) => c.course.status === "PUBLISHED").reduce((s, c) => s + (coursePrice(c.course) ?? 0), 0);
    return {
      ...none, kind: "combo", cartItemId: i.id, comboId: k.id, title: k.title, slug: `/combos/${k.slug}`, unitCents: k.priceCents, listCents: Math.max(list, k.priceCents), courseIds: ids,
      problem: k.status !== "ACTIVE" || ids.length === 0 ? "Combo indisponível" : ids.every((id) => owned.all.has(id)) ? "Você já tem todos os cursos" : null,
    };
  });
}

// ============================================================ cupons

export const couponSchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,30}$/, "Código: 3 a 30 letras, números, hífen ou sublinhado."),
  type: z.enum(["PERCENT", "FIXED"]),
  value: z.string().trim().min(1, "Informe o valor."),
  minSubtotal: z.string().trim().optional(),
  maxUses: z.string().trim().optional().transform((v) => (v ? Number(v) : null)).refine((v) => v === null || (Number.isInteger(v) && v > 0 && v < 1_000_000), "Limite inválido."),
  validFrom: z.string().trim().optional().transform((v) => (v ? new Date(v) : null)),
  validUntil: z.string().trim().optional().transform((v) => (v ? new Date(v) : null)),
});

const reais = (v: string | undefined) => (v ? Math.round(Number(v.replace(/\./g, "").replace(",", ".")) * 100) : 0);

export async function createCoupon(ctx: AuthContext, input: unknown) {
  assertCan(ctx, "sales.manage");
  const d = couponSchema.parse(input);
  const value = d.type === "PERCENT" ? Number(d.value.replace(",", ".")) : reais(d.value);
  if (!Number.isFinite(value) || value <= 0 || (d.type === "PERCENT" && (value > 100 || !Number.isInteger(value)))) throw invalid(d.type === "PERCENT" ? "Percentual deve ser um número inteiro de 1 a 100." : "Valor do desconto inválido.");
  const minSubtotalCents = reais(d.minSubtotal);
  if (!Number.isFinite(minSubtotalCents) || minSubtotalCents < 0) throw invalid("Valor mínimo inválido.");
  if (d.validFrom && d.validUntil && d.validUntil <= d.validFrom) throw invalid("O fim da validade deve ser depois do início.");
  try {
    const c = await db.coupon.create({ data: { companyId: ctx.companyId!, code: d.code, type: d.type, value, minSubtotalCents, maxUses: d.maxUses, validFrom: d.validFrom, validUntil: d.validUntil } });
    await audit({ action: "coupon.created", companyId: ctx.companyId, actorUserId: ctx.userId, entityType: "coupon", entityId: c.id, metadata: { code: c.code } });
    return c;
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") throw conflict("Já existe um cupom com este código.");
    throw e;
  }
}

export async function setCouponActive(ctx: AuthContext, id: string, active: boolean) {
  assertCan(ctx, "sales.manage");
  const r = await db.coupon.updateMany({ where: { id, companyId: ctx.companyId! }, data: { active } });
  if (!r.count) throw notFound();
  await audit({ action: active ? "coupon.activated" : "coupon.deactivated", companyId: ctx.companyId, actorUserId: ctx.userId, entityType: "coupon", entityId: id });
}

export async function listCoupons(ctx: AuthContext) {
  assertCan(ctx, "sales.manage");
  return db.coupon.findMany({ where: { companyId: ctx.companyId! }, orderBy: { createdAt: "desc" } });
}

async function resolveCoupon(companyId: string, code: string | null | undefined, subtotal: number) {
  if (!code) return null;
  const c = await db.coupon.findUnique({ where: { companyId_code: { companyId, code: code.trim().toUpperCase() } } });
  const t = now();
  if (!c || !c.active) throw invalid("Cupom inválido.");
  if (c.validFrom && c.validFrom > t) throw invalid("Este cupom ainda não está válido.");
  if (c.validUntil && c.validUntil < t) throw invalid("Este cupom expirou.");
  if (c.maxUses !== null && c.usedCount >= c.maxUses) throw invalid("Este cupom atingiu o limite de usos.");
  if (subtotal < c.minSubtotalCents) throw invalid("O valor da compra não atinge o mínimo deste cupom.");
  const discount = c.type === "PERCENT" ? Math.floor((subtotal * c.value) / 100) : Math.min(c.value, subtotal);
  return { coupon: c, discount };
}

/** Distribui o desconto entre os itens, proporcionalmente; a soma bate exatamente. */
export { allocateDiscount };

export async function cartView(ctx: AuthContext, couponCode?: string | null) {
  const lines = await cartLines(ctx);
  const valid = lines.filter((l) => !l.problem);
  const subtotal = valid.reduce((s, l) => s + l.unitCents, 0);
  let coupon: { code: string; discount: number } | null = null, couponError: string | null = null;
  if (couponCode && valid.length) {
    try {
      const r = await resolveCoupon(ctx.companyId!, couponCode, subtotal);
      if (r) coupon = { code: r.coupon.code, discount: r.discount };
    } catch (e) { couponError = (e as Error).message; }
  }
  const discount = coupon?.discount ?? 0;
  return { lines, subtotal, discount, total: subtotal - discount, coupon, couponError, bumps: await bumpOffers(ctx, lines) };
}

/** Ofertas extras dos cursos do carrinho que a pessoa ainda não tem nem colocou no carrinho. */
async function bumpOffers(ctx: AuthContext, lines: Line[]) {
  const parentIds = lines.filter((l) => l.kind === "course" && !l.problem && l.courseId).map((l) => l.courseId!);
  if (!parentIds.length) return [];
  const parents = await db.course.findMany({ where: { id: { in: parentIds }, bumpCourseId: { not: null }, bumpPriceCents: { not: null } }, select: { id: true, bumpPriceCents: true, bumpCourse: true } });
  const inCart = new Set(lines.flatMap((l) => l.courseIds));
  const owned = await activeCourseIds(ctx.userId, parents.flatMap((p) => (p.bumpCourse ? [p.bumpCourse.id] : [])));
  const t = now();
  const seen = new Set<string>();
  return parents.flatMap((p) => {
    const b = p.bumpCourse;
    if (!b || seen.has(b.id) || inCart.has(b.id) || owned.all.has(b.id)) return [];
    const sellable = b.status === "PUBLISHED" && !b.isTemplate && b.companyId === ctx.companyId && (!b.publishAt || b.publishAt <= t) && !(b.closeAt && b.closeAt < t);
    const list = coursePrice(b);
    if (!sellable || list === null || !p.bumpPriceCents || p.bumpPriceCents >= list) return [];
    seen.add(b.id);
    return [{ parentCourseId: p.id, courseId: b.id, title: b.title, slug: `/cursos/${b.slug}`, priceCents: p.bumpPriceCents, listCents: list, summary: b.subtitle ?? null }];
  });
}

const bumpSchema = z.object({
  bumpCourseId: z.string().trim().optional().default(""),
  bumpPrice: z.string().trim().optional().default(""),
});

/** Configura a oferta extra do curso (vazio desliga). O preço especial precisa ser menor que o preço atual do outro curso. */
export async function setCourseBump(ctx: AuthContext, courseId: string, input: unknown) {
  assertCan(ctx, "sales.manage");
  const companyId = ctx.companyId!;
  const course = await db.course.findFirst({ where: { id: courseId, companyId }, select: { id: true } });
  if (!course) throw notFound("Curso não encontrado.");
  const d = bumpSchema.parse(input);
  if (!d.bumpCourseId) {
    await db.course.update({ where: { id: course.id }, data: { bumpCourseId: null, bumpPriceCents: null } });
  } else {
    if (d.bumpCourseId === course.id) throw invalid("Escolha outro curso para a oferta.");
    const b = await db.course.findFirst({ where: { ...sellableCourse(companyId), id: d.bumpCourseId } });
    if (!b) throw invalid("O curso da oferta precisa estar publicado e à venda.");
    const price = reais(d.bumpPrice);
    if (!Number.isFinite(price) || price <= 0) throw new z.ZodError([{ code: "custom", path: ["bumpPrice"], message: "Informe o preço especial." }]);
    const current = coursePrice(b);
    if (current === null) throw invalid("Defina o preço do outro curso antes de criar a oferta.");
    if (price >= current) throw new z.ZodError([{ code: "custom", path: ["bumpPrice"], message: `O preço especial deve ser menor que o preço atual (${(current / 100).toFixed(2).replace(".", ",")}).` }]);
    await db.course.update({ where: { id: course.id }, data: { bumpCourseId: b.id, bumpPriceCents: price } });
  }
  await audit({ action: "course.bump_updated", companyId, actorUserId: ctx.userId, entityType: "course", entityId: course.id, metadata: { bumpCourseId: d.bumpCourseId || null }, ip: ctx.ip, userAgent: ctx.userAgent });
}

// ============================================================ pedidos e checkout

const ORDER_TTL_MS = 3 * 24 * 3600_000;

export async function checkout(ctx: AuthContext, couponCode: string | null, baseUrl: string, affiliateCode?: string | null) {
  const companyId = buyer(ctx);
  await rateLimit(`checkout:${ctx.userId}`, 10, 3600_000);
  const lines = await cartLines(ctx);
  const blocked = lines.find((l) => l.problem);
  if (blocked) throw invalid(`Remova do carrinho: ${blocked.title} (${blocked.problem}).`);
  if (!lines.length) throw invalid("Seu carrinho está vazio.");
  const subtotal = lines.reduce((s, l) => s + l.unitCents, 0);
  const c = await resolveCoupon(companyId, couponCode, subtotal);
  const discount = c?.discount ?? 0;
  const total = subtotal - discount;
  const shares = allocateDiscount(lines.map((l) => l.unitCents), discount);

  let provider: PaymentProvider | null = null;
  if (total > 0) {
    try { provider = getPaymentProvider(); }
    catch (e) { if (e instanceof PaymentConfigError) throw invalid("Os pagamentos on-line ainda não estão configurados nesta plataforma. Fale com a escola."); throw e; }
  }
  const user = await db.user.findUniqueOrThrow({ where: { id: ctx.userId }, select: { name: true, email: true } });
  const aff = await resolveAffiliate(companyId, affiliateCode ?? null, ctx.userId);
  const order = await db.order.create({
    data: {
      companyId, userId: ctx.userId, status: "PENDING", subtotalCents: subtotal, discountCents: discount, totalCents: total,
      couponId: c?.coupon.id ?? null, couponCode: c?.coupon.code ?? null,
      provider: provider?.name ?? "free", testMode: provider?.testMode ?? false,
      buyerName: user.name, buyerEmail: user.email, expiresAt: new Date(Date.now() + ORDER_TTL_MS),
      affiliateId: aff.partnerId, affiliateNote: aff.note,
      items: { create: lines.map((l, i) => ({ courseId: l.courseId, comboId: l.comboId, mentorshipPackageId: l.packageId, mentorshipGroupId: l.groupId, title: l.title, unitCents: l.unitCents, discountCents: shares[i], courseIds: l.courseIds })) },
    },
    include: { items: true },
  });
  await audit({ action: "order.created", companyId, actorUserId: ctx.userId, entityType: "order", entityId: order.id, metadata: { number: order.number, total, coupon: order.couponCode }, ip: ctx.ip, userAgent: ctx.userAgent });

  if (!provider) {
    // 100% de desconto: não há cobrança, o pedido é concluído na hora.
    await applyPayment("free", { providerPaymentId: `free-${order.id}`, orderId: order.id, status: "APPROVED", statusDetail: "sem cobrança", method: "coupon", amountCents: 0 });
    await db.cartItem.deleteMany({ where: { userId: ctx.userId, companyId } });
    return { orderId: order.id, url: `/pedidos/${order.id}` };
  }
  try {
    const r = await provider.createCheckout({
      orderId: order.id, number: order.number, totalCents: total, buyer: { name: user.name, email: user.email },
      items: order.items.map((it) => ({ id: it.id, title: it.title, unitCents: it.unitCents - it.discountCents })),
      returnUrl: `${baseUrl}/pedidos/${order.id}`, notificationUrl: `${baseUrl}/api/pagamentos/webhook/${provider.name}`, expiresAt: order.expiresAt!,
    });
    await db.order.update({ where: { id: order.id }, data: { providerRef: r.ref, checkoutUrl: r.url } });
    await db.cartItem.deleteMany({ where: { userId: ctx.userId, companyId } });
    return { orderId: order.id, url: r.url };
  } catch (e) {
    await db.order.update({ where: { id: order.id }, data: { status: "FAILED" } });
    console.error("[checkout]", (e as Error).message);
    throw invalid("Não foi possível iniciar o pagamento agora. Tente novamente em instantes.");
  }
}

// ============================================================ licenças corporativas (compra em lote)

const licenseOrderSchema = z.object({
  courseId: z.string().min(1, "Escolha o curso."),
  quantity: z.coerce.number().int().min(1, "Mínimo 1 licença.").max(5000, "Máximo 5.000 licenças por pedido."),
});

/**
 * Compra de licenças em lote para uma empresa cliente. O pedido fica vinculado à
 * empresa; quando o pagamento é confirmado, as licenças entram no saldo dela
 * (ninguém é matriculado automaticamente: a distribuição é feita pelo portal).
 */
export async function buyLicenses(ctx: AuthContext, orgId: string, input: unknown, baseUrl: string) {
  const s = await orgAccess(ctx, orgId);
  assertOrgWide(s);
  if (s.org.status !== "ACTIVE") throw invalid("Empresa cliente inativa.");
  const d = licenseOrderSchema.parse(input);
  await rateLimit(`licenses:${ctx.userId}`, 20, 3600_000);
  const course = await db.course.findFirst({ where: { id: d.courseId, ...sellableCourse(s.org.companyId) }, select: { id: true, title: true, priceCents: true, promoPriceCents: true } });
  if (!course) throw invalid("Curso indisponível para venda.");
  const unit = coursePrice(course);
  if (unit === null) throw invalid("O preço deste curso ainda não foi definido. Fale com a escola.");
  const total = unit * d.quantity;
  let provider: PaymentProvider | null = null;
  if (total > 0) {
    try { provider = getPaymentProvider(); }
    catch (e) { if (e instanceof PaymentConfigError) throw invalid("Os pagamentos on-line ainda não estão configurados nesta plataforma. Fale com a escola."); throw e; }
  }
  const user = await db.user.findUniqueOrThrow({ where: { id: ctx.userId }, select: { name: true, email: true } });
  const title = `${d.quantity} licença${d.quantity > 1 ? "s" : ""}: ${course.title} (${s.org.name})`;
  const order = await db.order.create({
    data: {
      companyId: s.org.companyId, userId: ctx.userId, clientOrgId: orgId, status: "PENDING", subtotalCents: total, discountCents: 0, totalCents: total,
      provider: provider?.name ?? "free", testMode: provider?.testMode ?? false,
      buyerName: user.name, buyerEmail: user.email, expiresAt: new Date(Date.now() + ORDER_TTL_MS),
      items: { create: [{ courseId: course.id, title, unitCents: unit, quantity: d.quantity, discountCents: 0, courseIds: [] }] },
    },
  });
  await audit({ action: "order.created", companyId: s.org.companyId, actorUserId: ctx.userId, entityType: "order", entityId: order.id, metadata: { number: order.number, total, clientOrgId: orgId, licenses: d.quantity }, ip: ctx.ip, userAgent: ctx.userAgent });
  if (!provider) {
    await applyPayment("free", { providerPaymentId: `free-${order.id}`, orderId: order.id, status: "APPROVED", statusDetail: "sem cobrança", method: "free", amountCents: 0 });
    return { orderId: order.id, url: `/pedidos/${order.id}` };
  }
  try {
    const r = await provider.createCheckout({
      orderId: order.id, number: order.number, totalCents: total, buyer: { name: user.name, email: user.email },
      items: [{ id: order.id, title, unitCents: total }],
      returnUrl: `${baseUrl}/pedidos/${order.id}`, notificationUrl: `${baseUrl}/api/pagamentos/webhook/${provider.name}`, expiresAt: order.expiresAt!,
    });
    await db.order.update({ where: { id: order.id }, data: { providerRef: r.ref, checkoutUrl: r.url } });
    return { orderId: order.id, url: r.url };
  } catch (e) {
    await db.order.update({ where: { id: order.id }, data: { status: "FAILED" } });
    console.error("[licenses]", (e as Error).message);
    throw invalid("Não foi possível iniciar o pagamento agora. Tente novamente em instantes.");
  }
}

export async function myOrders(ctx: AuthContext) {
  return db.order.findMany({ where: { userId: ctx.userId, companyId: ctx.companyId ?? undefined }, orderBy: { createdAt: "desc" }, include: { items: true } });
}

export async function getMyOrder(ctx: AuthContext, id: string) {
  const o = await db.order.findUnique({ where: { id }, include: { items: true, payments: { orderBy: { createdAt: "desc" } } } });
  if (!o || o.userId !== ctx.userId) throw notFound("Pedido não encontrado.");
  return o;
}

export async function cancelMyOrder(ctx: AuthContext, id: string) {
  const r = await db.order.updateMany({ where: { id, userId: ctx.userId, status: { in: ["PENDING", "FAILED"] } }, data: { status: "CANCELLED", cancelledAt: now() } });
  if (!r.count) throw invalid("Este pedido não pode mais ser cancelado.");
  await audit({ action: "order.cancelled", companyId: ctx.companyId, actorUserId: ctx.userId, entityType: "order", entityId: id });
}

// ============================================================ pagamentos (webhooks)

/** Trava a linha do pedido até o fim da transação (evita corrida entre notificações). */
async function lockOrder(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${id} FOR UPDATE`;
  return tx.order.findUnique({ where: { id }, include: { items: true } });
}

/**
 * Aplica o estado de um pagamento ao pedido. Idempotente: pode ser chamado
 * várias vezes com a mesma informação (reentregas de webhook) sem efeito duplo.
 */
export async function applyPayment(providerName: string, p: ProviderPayment) {
  if (!p.orderId) return { ignored: "sem referência de pedido" };
  return db.$transaction(async (tx) => {
    const order = await lockOrder(tx, p.orderId!);
    if (!order) return { ignored: "pedido inexistente" };
    if (order.provider !== providerName) return { ignored: "provedor diferente" };
    await tx.payment.upsert({
      where: { provider_providerPaymentId: { provider: providerName, providerPaymentId: p.providerPaymentId } },
      create: { orderId: order.id, provider: providerName, providerPaymentId: p.providerPaymentId, status: p.status, statusDetail: p.statusDetail, method: p.method, amountCents: p.amountCents },
      update: { status: p.status, statusDetail: p.statusDetail, method: p.method, amountCents: p.amountCents },
    });
    const base = { companyId: order.companyId, entityType: "order", entityId: order.id } as const;

    if (p.status === "APPROVED") {
      if (order.status === "PAID" || order.status === "REFUNDED") return { status: order.status };
      if (p.amountCents < order.totalCents) {
        await audit({ ...base, action: "payment.amount_mismatch", metadata: { paid: p.amountCents, expected: order.totalCents, paymentId: p.providerPaymentId } }, tx);
        return { status: order.status, mismatch: true };
      }
      await tx.order.update({ where: { id: order.id }, data: { status: "PAID", paidAt: now(), feeCents: Math.max(0, p.feeCents ?? 0) } });
      if (order.couponId) await tx.coupon.update({ where: { id: order.couponId }, data: { usedCount: { increment: 1 } } });
      await grantAccess(tx, order);
      await createCommissions(tx, order.id);
      await notify(tx, order.companyId, [order.userId], { kind: "order", title: "Compra aprovada", body: `Pedido nº ${order.number} confirmado. O que você comprou já está liberado.`, url: `/pedidos/${order.id}` });
      await audit({ ...base, action: "order.paid", actorUserId: order.userId, metadata: { number: order.number, total: order.totalCents, method: p.method } }, tx);
      return { status: "PAID" };
    }
    if (p.status === "REFUNDED" || p.status === "CHARGED_BACK") {
      if (order.status !== "PAID") return { status: order.status };
      await tx.order.update({ where: { id: order.id }, data: { status: "REFUNDED", refundedAt: now() } });
      await revokeAccess(tx, order.id);
      await reverseCommissions(tx, order.id);
      await audit({ ...base, action: p.status === "CHARGED_BACK" ? "order.charged_back" : "order.refunded", metadata: { number: order.number } }, tx);
      return { status: "REFUNDED" };
    }
    if ((p.status === "REJECTED" || p.status === "CANCELLED") && order.status === "PENDING") {
      await tx.order.update({ where: { id: order.id }, data: { status: "FAILED" } });
      return { status: "FAILED" };
    }
    return { status: order.status };
  });
}

async function grantAccess(tx: Tx, order: { id: string; companyId: string; userId: string; clientOrgId: string | null; items: { courseId: string | null; quantity: number; courseIds: string[]; mentorshipPackageId: string | null; mentorshipGroupId: string | null }[] }) {
  if (order.clientOrgId) return grantLicensesForOrder(tx, order);
  for (const it of order.items) {
    if (it.mentorshipPackageId) await grantCreditsForOrder(tx, order, it.mentorshipPackageId);
    if (it.mentorshipGroupId) await addMember(tx, it.mentorshipGroupId, order.userId, order.id);
  }
  const ids = [...new Set(order.items.flatMap((i) => i.courseIds))];
  const direct = new Set(order.items.map((i) => i.courseId));
  const courses = await tx.course.findMany({ where: { id: { in: ids }, companyId: order.companyId }, select: { id: true, accessDays: true } });
  for (const c of courses) {
    const expiresAt = c.accessDays ? new Date(Date.now() + c.accessDays * 86_400_000) : null;
    const e = await tx.enrollment.findUnique({ where: currentKey(order.userId, c.id) });
    if (!e) {
      await tx.enrollment.create({ data: { companyId: order.companyId, userId: order.userId, courseId: c.id, source: "PURCHASE", orderId: order.id, expiresAt } });
    } else if (isFinished(e) && (direct.has(c.id) || accessEnded(e))) {
      // Comprou de novo um curso concluído: começa outra edição, com novo certificado.
      await openNewEdition(tx, e, { source: "PURCHASE", orderId: order.id, expiresAt });
    } else if (e.status === "COMPLETED") {
      // Veio dentro de um combo e o acesso ainda vale: mantém a conclusão.
      await tx.enrollment.update({ where: { id: e.id }, data: { orderId: order.id, expiresAt } });
    } else {
      await tx.enrollment.update({ where: { id: e.id }, data: { status: "ACTIVE", source: "PURCHASE", orderId: order.id, expiresAt, cancelledAt: null } });
    }
  }
}

async function revokeAccess(tx: Tx, orderId: string) {
  await revokeCreditsForOrder(tx, orderId);
  await removeMembersForOrder(tx, orderId);
  await revokeLicensesForOrder(tx, orderId);
  await tx.enrollment.updateMany({ where: { orderId, ...CURRENT, status: { in: ["ACTIVE", "COMPLETED"] } }, data: { status: "CANCELLED", cancelledAt: now() } });
}

/** Processa um webhook já com o corpo bruto. Registra o evento para idempotência. */
export async function handleWebhook(providerName: string, req: { url: string; headers: Headers; body: string }) {
  const provider = providerByName(providerName);
  if (!provider) return { status: 404, message: "Provedor não configurado." };
  const parsed = await provider.parseWebhook(req);
  if (!parsed.ok) return { status: 401, message: parsed.reason };
  let payload: Prisma.InputJsonValue = {};
  try { payload = JSON.parse(req.body || "{}"); } catch { /* guarda vazio */ }
  const ev = await db.webhookEvent.upsert({
    where: { provider_eventKey: { provider: providerName, eventKey: parsed.eventKey } },
    create: { provider: providerName, eventKey: parsed.eventKey, payload },
    update: { attempts: { increment: 1 } },
  });
  if (ev.processedAt) return { status: 200, message: "Já processado." };
  if (parsed.ignore) {
    await db.webhookEvent.update({ where: { id: ev.id }, data: { processedAt: now() } });
    return { status: 200, message: "Ignorado." };
  }
  try {
    if (parsed.subscription || parsed.subscriptionRef) {
      await applySubscriptionState(providerName, parsed.subscription ?? (await provider.fetchSubscription(parsed.subscriptionRef!)));
    } else if (parsed.subscriptionCharge || parsed.subscriptionChargeId) {
      await applySubscriptionCharge(providerName, parsed.subscriptionCharge ?? (await provider.fetchSubscriptionCharge(parsed.subscriptionChargeId!)));
    } else {
      const payment = parsed.payment ?? (await provider.fetchPayment(parsed.paymentId!));
      await applyPayment(providerName, payment);
    }
    await db.webhookEvent.update({ where: { id: ev.id }, data: { processedAt: now(), error: null } });
    return { status: 200, message: "Processado." };
  } catch (e) {
    await db.webhookEvent.update({ where: { id: ev.id }, data: { error: String((e as Error).message).slice(0, 500) } });
    return { status: 500, message: "Falha ao processar; o provedor tentará novamente." };
  }
}

/** Expira pedidos pendentes vencidos (chamado pelo worker). */
export async function expireOrders() {
  const r = await db.order.updateMany({ where: { status: "PENDING", expiresAt: { lt: now() } }, data: { status: "EXPIRED" } });
  return r.count;
}

// ============================================================ gestão de vendas

function salesScope(ctx: AuthContext): Prisma.OrderWhereInput {
  if (can(ctx, "finance.read")) return { companyId: ctx.companyId! };
  if (can(ctx, "sales.read_own")) {
    return { companyId: ctx.companyId!, items: { some: { course: { OR: [{ ownerId: ctx.userId }, { instructors: { some: { userId: ctx.userId } } }] } } } };
  }
  throw forbidden();
}

export const ORDER_STATUS = { PENDING: "Aguardando pagamento", PAID: "Pago", FAILED: "Pagamento recusado", CANCELLED: "Cancelado", EXPIRED: "Expirado", REFUNDED: "Reembolsado" } as const;

export async function listOrders(ctx: AuthContext, opts: { status?: string; q?: string; page?: number } = {}) {
  const where: Prisma.OrderWhereInput = {
    ...salesScope(ctx),
    ...(opts.status && opts.status in ORDER_STATUS ? { status: opts.status as keyof typeof ORDER_STATUS } : {}),
    ...(opts.q ? { OR: [{ buyerName: { contains: opts.q, mode: "insensitive" } }, { buyerEmail: { contains: opts.q, mode: "insensitive" } }, ...(/^\d+$/.test(opts.q) ? [{ number: Number(opts.q) }] : [])] } : {}),
  };
  const page = Math.max(1, opts.page ?? 1), pageSize = 30;
  const [rows, total] = await Promise.all([
    db.order.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize, include: { items: { select: { title: true } } } }),
    db.order.count({ where }),
  ]);
  return { rows, total, page, pageSize, full: can(ctx, "finance.read") };
}

export async function salesSummary(ctx: AuthContext) {
  const scope = salesScope(ctx);
  const since30 = new Date(Date.now() - 30 * 86_400_000);
  const [paid30, pending, refunded30, allPaid] = await Promise.all([
    db.order.aggregate({ where: { ...scope, status: "PAID", paidAt: { gte: since30 } }, _sum: { totalCents: true }, _count: true }),
    db.order.count({ where: { ...scope, status: "PENDING" } }),
    db.order.aggregate({ where: { ...scope, status: "REFUNDED", refundedAt: { gte: since30 } }, _sum: { totalCents: true }, _count: true }),
    db.order.aggregate({ where: { ...scope, status: "PAID" }, _sum: { totalCents: true }, _count: true }),
  ]);
  const revenue30 = paid30._sum.totalCents ?? 0;
  return {
    revenue30, orders30: paid30._count, avgTicket30: paid30._count ? Math.round(revenue30 / paid30._count) : 0,
    pending, refunded30: refunded30._sum.totalCents ?? 0, refundedCount30: refunded30._count,
    revenueAll: allPaid._sum.totalCents ?? 0, ordersAll: allPaid._count,
  };
}

export async function getOrderAdmin(ctx: AuthContext, id: string) {
  const o = await db.order.findFirst({
    where: { id, ...salesScope(ctx) },
    include: { items: true, payments: { orderBy: { createdAt: "desc" } }, enrollments: { select: { id: true, status: true, course: { select: { title: true } } } } },
  });
  if (!o) throw notFound("Pedido não encontrado.");
  return { ...o, canRefund: can(ctx, "finance.manage") && o.status === "PAID" };
}

export async function refundOrder(ctx: AuthContext, id: string) {
  assertCan(ctx, "finance.manage");
  const o = await db.order.findFirst({ where: { id, companyId: ctx.companyId! }, include: { payments: true } });
  if (!o) throw notFound();
  if (o.status !== "PAID") throw invalid("Só pedidos pagos podem ser reembolsados.");
  const pay = o.payments.find((p) => p.status === "APPROVED");
  if (o.totalCents > 0) {
    if (!pay) throw invalid("Pagamento aprovado não encontrado para este pedido.");
    const provider = providerByName(o.provider);
    if (!provider) throw invalid("O provedor deste pedido não está configurado; faça o estorno pelo painel do provedor.");
    try { await provider.refund(pay.providerPaymentId, `refund-${o.id}`); }
    catch (e) { console.error("[refund]", (e as Error).message); throw invalid("O provedor recusou o reembolso. Verifique no painel do provedor."); }
  }
  await applyPayment(o.provider, {
    providerPaymentId: pay?.providerPaymentId ?? `free-${o.id}`, orderId: o.id, status: "REFUNDED", statusDetail: "reembolso solicitado na plataforma",
    method: pay?.method ?? "coupon", amountCents: pay?.amountCents ?? 0,
  });
  await audit({ action: "order.refund_requested", companyId: o.companyId, actorUserId: ctx.userId, entityType: "order", entityId: o.id, metadata: { number: o.number }, ip: ctx.ip, userAgent: ctx.userAgent });
}

// ============================================================ combos

export const comboSchema = z.object({
  title: z.string().trim().min(3, "Informe o nome do combo.").max(160),
  description: z.string().trim().max(5000).optional().transform((v) => v || null),
  price: z.string().trim().min(1, "Informe o preço."),
  status: z.enum(["DRAFT", "ACTIVE", "ARCHIVED"]),
});

export async function saveCombo(ctx: AuthContext, id: string | null, input: unknown, courseIds: string[]) {
  assertCan(ctx, "sales.manage");
  const companyId = ctx.companyId!;
  const d = comboSchema.parse(input);
  const priceCents = reais(d.price);
  if (!Number.isFinite(priceCents) || priceCents <= 0) throw invalid("Preço inválido.");
  const ids = [...new Set(courseIds)];
  if (ids.length < 2) throw invalid("Um combo precisa de pelo menos 2 cursos.");
  const ok = await db.course.count({ where: { id: { in: ids }, companyId, isTemplate: false } });
  if (ok !== ids.length) throw invalid("Curso inválido no combo.");
  if (d.status === "ACTIVE") {
    const pub = await db.course.count({ where: { id: { in: ids }, status: "PUBLISHED" } });
    if (pub !== ids.length) throw invalid("Para ativar o combo, todos os cursos precisam estar publicados.");
  }
  if (id) {
    const ex = await db.combo.findFirst({ where: { id, companyId } });
    if (!ex) throw notFound();
    await db.$transaction([
      db.combo.update({ where: { id }, data: { title: d.title, description: d.description, priceCents, status: d.status } }),
      db.comboCourse.deleteMany({ where: { comboId: id } }),
      db.comboCourse.createMany({ data: ids.map((courseId) => ({ comboId: id, courseId })) }),
    ]);
    await audit({ action: "combo.updated", companyId, actorUserId: ctx.userId, entityType: "combo", entityId: id });
    return { id };
  }
  let slug = slugify(d.title), n = 2;
  while (await db.combo.findFirst({ where: { companyId, slug } })) slug = `${slugify(d.title)}-${n++}`;
  const c = await db.combo.create({ data: { companyId, title: d.title, slug, description: d.description, priceCents, status: d.status, courses: { create: ids.map((courseId) => ({ courseId })) } } });
  await audit({ action: "combo.created", companyId, actorUserId: ctx.userId, entityType: "combo", entityId: c.id, metadata: { title: c.title } });
  return { id: c.id };
}

export async function listCombos(ctx: AuthContext) {
  assertCan(ctx, "sales.manage");
  return db.combo.findMany({ where: { companyId: ctx.companyId! }, orderBy: { createdAt: "desc" }, include: { courses: { include: { course: { select: { id: true, title: true, priceCents: true, promoPriceCents: true } } } }, _count: { select: { orderItems: true } } } });
}

export async function getCombo(ctx: AuthContext, id: string) {
  assertCan(ctx, "sales.manage");
  const c = await db.combo.findFirst({ where: { id, companyId: ctx.companyId! }, include: { courses: true } });
  if (!c) throw notFound();
  return c;
}

export async function sellableCoursesForCombo(ctx: AuthContext) {
  assertCan(ctx, "sales.manage");
  return db.course.findMany({ where: { companyId: ctx.companyId!, isTemplate: false, status: { not: "ARCHIVED" } }, orderBy: { title: "asc" }, select: { id: true, title: true, status: true, priceCents: true, promoPriceCents: true } });
}
