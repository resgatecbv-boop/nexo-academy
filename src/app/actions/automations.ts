"use server";

import { revalidatePath } from "next/cache";
import { toActionState, type ActionState } from "@/lib/errors";
import { requireAuth } from "@/lib/auth/current";
import { formToObject } from "@/server/validation";
import * as A from "@/server/automations";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");

export async function saveRuleAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const id = str(fd, "id") || null;
    await A.saveRule(await requireAuth(), id, formToObject(fd));
    revalidatePath("/painel/automacoes");
    return { ok: true, message: id ? "Automação atualizada." : "Automação criada e ligada." };
  } catch (e) { return toActionState(e); }
}

export async function toggleRuleAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const active = str(fd, "active") === "1";
    await A.setRuleActive(await requireAuth(), str(fd, "id"), active);
    revalidatePath("/painel/automacoes");
    return { ok: true, message: active ? "Automação ligada." : "Automação pausada." };
  } catch (e) { return toActionState(e); }
}

export async function deleteRuleAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    await A.deleteRule(await requireAuth(), str(fd, "id"));
    revalidatePath("/painel/automacoes");
    return { ok: true, message: "Automação excluída." };
  } catch (e) { return toActionState(e); }
}

export async function optOutAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    await A.optOut(str(fd, "c"), str(fd, "u"), str(fd, "s"));
    return { ok: true, message: "Pronto. Você não vai mais receber as mensagens automáticas desta escola." };
  } catch (e) { return toActionState(e); }
}
