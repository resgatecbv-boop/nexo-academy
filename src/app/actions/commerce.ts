"use server";

import { cookies } from "next/headers";
import { AFF_COOKIE } from "@/server/marketplace/affiliates";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { toActionState, type ActionState } from "@/lib/errors";
import { getAuth, requireAuth } from "@/lib/auth/current";
import * as commerce from "@/server/commerce";
import * as learning from "@/server/learning";
import { formToObject } from "@/server/validation";
import { SimulatorProvider, providerByName } from "@/lib/payments";
import { randomUUID } from "node:crypto";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");
const baseUrl = () => (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
const safeBack = (v: string) => (v.startsWith("/") && !v.startsWith("//") ? v : "/cursos");

/** Adiciona ao carrinho. Visitante sem login vai para o cadastro e volta para a página. */
export async function addToCartAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const back = safeBack(str(fd, "back"));
  const ctx = await getAuth();
  if (!ctx) redirect(`/entrar?next=${encodeURIComponent(back)}`);
  try {
    await commerce.addToCart(ctx, { courseId: str(fd, "courseId") || undefined, comboId: str(fd, "comboId") || undefined, packageId: str(fd, "packageId") || undefined, groupId: str(fd, "groupId") || undefined, bumpOf: str(fd, "bumpOf") || undefined });
  } catch (e) { return toActionState(e); }
  revalidatePath("/", "layout");
  redirect(str(fd, "go") === "cart" ? "/carrinho" : `${back}${back.includes("?") ? "&" : "?"}adicionado=1`);
}

export async function freeEnrollAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const back = safeBack(str(fd, "back"));
  const ctx = await getAuth();
  if (!ctx) redirect(`/entrar?next=${encodeURIComponent(back)}`);
  try { await learning.selfEnroll(ctx, str(fd, "courseId"), { renew: str(fd, "renew") === "on" }); }
  catch (e) { return toActionState(e); }
  redirect(`/aprender/${str(fd, "courseId")}`);
}

export async function removeFromCartAction(fd: FormData) {
  const ctx = await requireAuth();
  await commerce.removeFromCart(ctx, str(fd, "itemId"));
  revalidatePath("/carrinho");
}

export async function checkoutAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let url: string;
  try {
    const ctx = await requireAuth();
    const aff = (await cookies()).get(AFF_COOKIE)?.value ?? null;
    url = (await commerce.checkout(ctx, str(fd, "coupon") || null, baseUrl(), aff)).url;
  } catch (e) { return toActionState(e); }
  redirect(url);
}

export async function cancelMyOrderAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await commerce.cancelMyOrder(ctx, str(fd, "orderId"));
    revalidatePath(`/pedidos/${str(fd, "orderId")}`);
    return { ok: true, message: "Pedido cancelado." };
  } catch (e) { return toActionState(e); }
}

// ----- gestão

export async function createCouponAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await commerce.createCoupon(ctx, formToObject(fd));
    revalidatePath("/painel/cupons");
    return { ok: true, message: "Cupom criado." };
  } catch (e) { return toActionState(e); }
}

export async function toggleCouponAction(fd: FormData) {
  const ctx = await requireAuth();
  await commerce.setCouponActive(ctx, str(fd, "id"), str(fd, "active") === "1");
  revalidatePath("/painel/cupons");
}

export async function saveComboAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let id: string;
  try {
    const ctx = await requireAuth();
    id = (await commerce.saveCombo(ctx, str(fd, "id") || null, formToObject(fd), fd.getAll("courses").map(String))).id;
  } catch (e) { return toActionState(e); }
  revalidatePath("/painel/combos");
  redirect(`/painel/combos/${id}?salvo=1`);
}

export async function refundOrderAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await commerce.refundOrder(ctx, str(fd, "orderId"));
    revalidatePath(`/painel/vendas/${str(fd, "orderId")}`);
    return { ok: true, message: "Reembolso registrado e acesso aos cursos removido." };
  } catch (e) { return toActionState(e); }
}

/**
 * Simulador local (somente desenvolvimento): gera uma notificação assinada e a
 * entrega pelo mesmo caminho dos webhooks reais.
 */
export async function simulatePaymentAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const orderId = str(fd, "orderId");
  try {
    const ctx = await requireAuth();
    if (!providerByName("simulador")) return { error: "O simulador está desativado." };
    const order = await commerce.getMyOrder(ctx, orderId);
    if (order.provider !== "simulador") return { error: "Este pedido não usa o simulador." };
    const outcome = str(fd, "outcome");
    const body = JSON.stringify({
      eventId: randomUUID(), paymentId: `sim-${randomUUID().slice(0, 8)}`, orderId,
      status: outcome === "reject" ? "REJECTED" : "APPROVED", method: outcome === "card" ? "credit_card" : "pix", amountCents: order.totalCents,
    });
    const headers = new Headers({ "x-sim-signature": SimulatorProvider.sign(body) });
    const r = await commerce.handleWebhook("simulador", { url: `${baseUrl()}/api/pagamentos/webhook/simulador`, headers, body });
    if (r.status !== 200) return { error: r.message };
  } catch (e) { return toActionState(e); }
  redirect(`/pedidos/${orderId}`);
}

export async function setCourseBumpAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const courseId = str(fd, "courseId");
    await commerce.setCourseBump(await requireAuth(), courseId, { bumpCourseId: str(fd, "bumpCourseId"), bumpPrice: str(fd, "bumpPrice") });
    revalidatePath(`/painel/cursos/${courseId}`);
    return { ok: true, message: str(fd, "bumpCourseId") ? "Oferta extra salva." : "Oferta extra desligada." };
  } catch (e) { return toActionState(e); }
}
