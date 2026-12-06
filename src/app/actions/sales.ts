"use server";

import { revalidatePath } from "next/cache";
import { toActionState, type ActionState } from "@/lib/errors";
import { requireAuth } from "@/lib/auth/current";
import { formToObject } from "@/server/validation";
import { updateSalesSettings } from "@/server/branding";
import { isImageKind, removeImage, uploadImage } from "@/server/sales-images";

export async function updateSalesSettingsAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await updateSalesSettings(ctx, formToObject(fd));
    revalidatePath("/", "layout");
    return { ok: true, message: "Páginas de venda atualizadas." };
  } catch (e) {
    return toActionState(e);
  }
}

export async function uploadImageAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    const kind = String(fd.get("kind")), id = String(fd.get("id"));
    if (!isImageKind(kind)) return { error: "Tipo de imagem inválido." };
    const f = fd.get("image");
    await uploadImage(ctx, kind, id, f instanceof File ? f : null);
    revalidatePath("/", "layout");
    return { ok: true, message: "Foto atualizada." };
  } catch (e) {
    return toActionState(e);
  }
}

export async function removeImageAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    const kind = String(fd.get("kind")), id = String(fd.get("id"));
    if (!isImageKind(kind)) return { error: "Tipo de imagem inválido." };
    await removeImage(ctx, kind, id);
    revalidatePath("/", "layout");
    return { ok: true, message: "Foto removida." };
  } catch (e) {
    return toActionState(e);
  }
}
