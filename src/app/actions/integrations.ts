"use server";

import { revalidatePath } from "next/cache";
import { toActionState, type ActionState } from "@/lib/errors";
import { requireAuth } from "@/lib/auth/current";
import { formToObject } from "@/server/validation";
import * as X from "@/server/external-sales";

const done = (message: string): ActionState => { revalidatePath("/painel/integracoes"); return { ok: true, message }; };

export async function saveIntegrationAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try { await X.saveIntegration(await requireAuth(), formToObject(fd)); return done("Integração salva."); } catch (e) { return toActionState(e); }
}
export async function toggleIntegrationAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try { const on = fd.get("active") === "1"; await X.setIntegrationActive(await requireAuth(), String(fd.get("provider")), on); return done(on ? "Integração retomada." : "Integração pausada."); } catch (e) { return toActionState(e); }
}
export async function removeIntegrationAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try { await X.removeIntegration(await requireAuth(), String(fd.get("provider"))); return done("Integração removida."); } catch (e) { return toActionState(e); }
}
export async function addProductMapAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try { await X.addProductMap(await requireAuth(), formToObject(fd)); return done("Produto vinculado."); } catch (e) { return toActionState(e); }
}
export async function removeProductMapAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try { await X.removeProductMap(await requireAuth(), String(fd.get("id"))); return done("Vínculo removido."); } catch (e) { return toActionState(e); }
}
