"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { toActionState, type ActionState } from "@/lib/errors";
import { getAuth, requireAuth } from "@/lib/auth/current";
import { formToObject } from "@/server/validation";
import { providerByName, SimulatorProvider } from "@/lib/payments";
import * as commerce from "@/server/commerce";
import * as S from "@/server/subscriptions";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");
const baseUrl = () => (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

export async function savePlanAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const id = str(fd, "id") || null;
    await S.savePlan(await requireAuth(), id, formToObject(fd), fd.getAll("courses").map(String));
    revalidatePath("/painel/assinaturas");
    return { ok: true, message: id ? "Plano atualizado." : "Plano criado." };
  } catch (e) { return toActionState(e); }
}

export async function togglePlanAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const active = str(fd, "active") === "1";
    await S.setPlanActive(await requireAuth(), str(fd, "id"), active);
    revalidatePath("/painel/assinaturas");
    return { ok: true, message: active ? "Plano à venda." : "Plano fora da vitrine." };
  } catch (e) { return toActionState(e); }
}

/** Assinar: visitante sem login vai para a entrada e volta para os planos. */
export async function subscribeAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const ctx = await getAuth();
  if (!ctx) redirect(`/entrar?next=${encodeURIComponent("/assinaturas")}`);
  let url: string;
  try { url = (await S.subscribe(ctx, str(fd, "planId"), baseUrl())).url; }
  catch (e) { return toActionState(e); }
  redirect(url);
}

export async function cancelSubscriptionAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    await S.cancelMySubscription(await requireAuth(), str(fd, "id"));
    revalidatePath("/assinaturas/minhas");
    return { ok: true, message: "Renovação cancelada. Seu acesso continua até o fim do período pago." };
  } catch (e) { return toActionState(e); }
}

/** Simulador local: gera a cobrança recorrente assinada e entrega pelo mesmo caminho dos webhooks reais. */
export async function simulateSubscriptionChargeAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const id = str(fd, "id");
  try {
    const ctx = await requireAuth();
    if (!providerByName("simulador")) return { error: "O simulador está desativado." };
    const sub = await S.getMySubscription(ctx, id);
    if (sub.provider !== "simulador" || !sub.providerRef) return { error: "Esta assinatura não usa o simulador." };
    const approved = str(fd, "outcome") !== "reject";
    const body = JSON.stringify({ kind: "subscription_charge", eventId: randomUUID(), charge: { chargeId: `simch-${randomUUID().slice(0, 8)}`, subscriptionRef: sub.providerRef, approved, amountCents: sub.priceCents, chargedAt: new Date().toISOString() } });
    const r = await commerce.handleWebhook("simulador", { url: `${baseUrl()}/api/pagamentos/webhook/simulador`, headers: new Headers({ "x-sim-signature": SimulatorProvider.sign(body) }), body });
    if (r.status !== 200) return { error: r.message };
  } catch (e) { return toActionState(e); }
  redirect("/assinaturas/minhas");
}
