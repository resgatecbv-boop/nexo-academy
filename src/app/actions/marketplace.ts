"use server";

import { revalidatePath } from "next/cache";
import { toActionState, type ActionState } from "@/lib/errors";
import { requireAuth } from "@/lib/auth/current";
import { formToObject } from "@/server/validation";
import * as P from "@/server/marketplace/partners";
import * as Pay from "@/server/marketplace/payouts";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");
async function run(fn: () => Promise<string | void>, ...paths: string[]): Promise<ActionState> {
  try {
    const message = await fn();
    for (const p of paths) revalidatePath(p);
    return { ok: true, message: message || undefined };
  } catch (e) { return toActionState(e); }
}

export const applyPartnerAction = async (_: ActionState, fd: FormData) => run(async () => {
  const kind = str(fd, "kind") === "affiliate" ? "affiliate" : "seller";
  await P.applyPartner(await requireAuth(), kind, formToObject(fd));
  return "Cadastro enviado. A administração vai analisar e você recebe a resposta por e-mail.";
}, "/painel/vendedor", "/painel/afiliado");

export const connectAccountAction = async (_: ActionState) => run(async () => {
  await P.connectPayoutAccount(await requireAuth());
  return "Conta de recebimento conectada.";
}, "/painel/vendedor", "/painel/afiliado");

export const requestPayoutAction = async (_: ActionState) => run(async () => {
  await Pay.requestPayout(await requireAuth());
  return "Repasse solicitado. A equipe financeira vai processá-lo.";
}, "/painel/vendedor", "/painel/afiliado", "/painel/repasses");

export const saveSettingsAction = async (_: ActionState, fd: FormData) => run(async () => {
  await P.saveSettings(await requireAuth(), formToObject(fd));
  return "Regras do marketplace salvas.";
}, "/painel/marketplace");

export const partnerStatusAction = async (_: ActionState, fd: FormData) => run(async () => {
  const status = str(fd, "status") as "APPROVED" | "SUSPENDED" | "REJECTED";
  await P.setPartnerStatus(await requireAuth(), str(fd, "id"), str(fd, "kind") === "affiliate" ? "affiliate" : "seller", status, str(fd, "note"));
  return "Situação atualizada e parceiro avisado por e-mail.";
}, "/painel/marketplace");

export const sellerShareAction = async (_: ActionState, fd: FormData) => run(async () => {
  await P.setSellerShare(await requireAuth(), str(fd, "id"), str(fd, "share"));
  return "Participação salva.";
}, "/painel/marketplace");

export const saveProductAction = async (_: ActionState, fd: FormData) => run(async () => {
  const ids = fd.getAll("coPartner").map(String), shares = fd.getAll("coShare").map(String);
  const coproducers = ids.map((partnerId, i) => ({ partnerId, share: shares[i] ?? "" })).filter((c) => c.partnerId);
  await P.saveProduct(await requireAuth(), str(fd, "courseId"), { sellerId: str(fd, "sellerId"), affiliate: str(fd, "affiliate"), coproducers });
  return "Produto atualizado.";
}, "/painel/marketplace/produtos");

export const processPayoutAction = async (_: ActionState, fd: FormData) => run(async () => {
  await Pay.processPayout(await requireAuth(), str(fd, "id"), str(fd, "mode") === "manual" ? "manual" : "provider", formToObject(fd));
  return "Repasse registrado como pago.";
}, "/painel/repasses");

export const cancelPayoutAction = async (_: ActionState, fd: FormData) => run(async () => {
  await Pay.cancelPayout(await requireAuth(), str(fd, "id"), str(fd, "reason"));
  return "Repasse cancelado; o saldo voltou ao parceiro.";
}, "/painel/repasses");
