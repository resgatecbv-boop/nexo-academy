"use server";

import { revalidatePath } from "next/cache";
import { toActionState, type ActionState } from "@/lib/errors";
import { requireAuth } from "@/lib/auth/current";
import { formToObject } from "@/server/validation";
import * as P from "@/server/saas/plans";
import * as D from "@/server/saas/domains";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");
async function run(fn: () => Promise<string | void>, ...paths: string[]): Promise<ActionState> {
  try {
    const message = await fn();
    for (const p of paths) revalidatePath(p);
    return { ok: true, message: message || undefined };
  } catch (e) { return toActionState(e); }
}

// ───────────── proprietário da plataforma

export const savePlanAction = async (_: ActionState, fd: FormData) => run(async () => {
  const id = str(fd, "id") || null;
  await P.savePlan(await requireAuth(), id, formToObject(fd));
  return id ? "Plano atualizado. Os novos limites valem na hora para quem usa este plano." : "Plano criado.";
}, "/painel/planos");

export const planActiveAction = async (_: ActionState, fd: FormData) => run(async () => {
  await P.setPlanActive(await requireAuth(), str(fd, "id"), str(fd, "active") === "1");
}, "/painel/planos");

export const assignPlanAction = async (_: ActionState, fd: FormData) => run(async () => {
  await P.assignPlan(await requireAuth(), str(fd, "companyId"), formToObject(fd));
  return "Plano aplicado e administradores da empresa avisados por e-mail.";
}, `/painel/empresas/${str(fd, "companyId")}`, "/painel/planos", "/painel/empresas");

export const cancelSubscriptionAction = async (_: ActionState, fd: FormData) => run(async () => {
  await P.cancelSubscription(await requireAuth(), str(fd, "companyId"));
  return "Assinatura cancelada.";
}, `/painel/empresas/${str(fd, "companyId")}`, "/painel/planos");

export const removeSubscriptionAction = async (_: ActionState, fd: FormData) => run(async () => {
  await P.removeSubscription(await requireAuth(), str(fd, "companyId"));
  return "A empresa voltou a ser de uso interno, sem limites de plano.";
}, `/painel/empresas/${str(fd, "companyId")}`, "/painel/planos");

export const invoicePaidAction = async (_: ActionState, fd: FormData) => run(async () => {
  await P.markInvoicePaid(await requireAuth(), str(fd, "id"), formToObject(fd));
  return "Pagamento registrado.";
}, `/painel/empresas/${str(fd, "companyId")}`, "/painel/planos");

export const voidInvoiceAction = async (_: ActionState, fd: FormData) => run(async () => {
  await P.voidInvoice(await requireAuth(), str(fd, "id"));
  return "Fatura cancelada.";
}, `/painel/empresas/${str(fd, "companyId")}`, "/painel/planos");

// ───────────── empresa contratante

export const requestPlanAction = async (_: ActionState, fd: FormData) => run(async () => {
  await P.requestPlanChange(await requireAuth(), str(fd, "planId"));
  return "Pedido enviado à administração da plataforma. Você recebe a confirmação por e-mail.";
}, "/painel/meu-plano");

export const addDomainAction = async (_: ActionState, fd: FormData) => run(async () => {
  await D.addDomain(await requireAuth(), formToObject(fd));
  return "Domínio cadastrado. Crie o registro TXT abaixo no seu provedor de DNS e clique em Verificar.";
}, "/painel/dominios");

export const verifyDomainAction = async (_: ActionState, fd: FormData) => {
  try {
    const r = await D.verifyDomain(await requireAuth(), str(fd, "id"));
    revalidatePath("/painel/dominios");
    // Em caso de falha, o motivo aparece no próprio cartão do domínio (último resultado da consulta).
    return r.ok ? { ok: true, message: "Domínio verificado." } : { ok: false };
  } catch (e) { return toActionState(e); }
};

export const primaryDomainAction = async (_: ActionState, fd: FormData) => run(async () => {
  await D.setPrimaryDomain(await requireAuth(), str(fd, "id"));
  return "Domínio principal alterado.";
}, "/painel/dominios");

export const removeDomainAction = async (_: ActionState, fd: FormData) => run(async () => {
  await D.removeDomain(await requireAuth(), str(fd, "id"));
}, "/painel/dominios");
