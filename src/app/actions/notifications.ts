"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { toActionState, type ActionState } from "@/lib/errors";
import { requireAuth } from "@/lib/auth/current";
import { formToObject } from "@/server/validation";
import * as N from "@/server/notifications";

export async function sendBroadcastAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const b = await N.sendBroadcast(await requireAuth(), formToObject(fd));
    revalidatePath("/painel/avisos");
    return { ok: true, message: `Aviso enviado para ${b.recipients} pessoa(s).` };
  } catch (e) { return toActionState(e); }
}

export async function markAllReadAction(): Promise<ActionState> {
  try {
    await N.markRead(await requireAuth());
    revalidatePath("/avisos");
    return { ok: true };
  } catch (e) { return toActionState(e); }
}

export async function registerDeviceAction(sub: unknown): Promise<ActionState> {
  try {
    await N.registerDevice(await requireAuth(), sub, (await headers()).get("user-agent"));
    return { ok: true, message: "Avisos ativados neste aparelho." };
  } catch (e) { return toActionState(e); }
}

export async function removeDeviceAction(endpoint: string): Promise<ActionState> {
  try {
    await N.removeDevice(await requireAuth(), String(endpoint));
    return { ok: true, message: "Avisos desativados neste aparelho." };
  } catch (e) { return toActionState(e); }
}

export async function deviceStatusAction(endpoint: string): Promise<boolean> {
  try { return await N.deviceIsMine(await requireAuth(), String(endpoint)); } catch { return false; }
}
