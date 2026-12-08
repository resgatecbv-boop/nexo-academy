"use server";

import { revalidatePath } from "next/cache";
import { toActionState, type ActionState } from "@/lib/errors";
import { requireAuth } from "@/lib/auth/current";
import { formToObject } from "@/server/validation";
import { saveVideoSettings } from "@/server/video-protection";

export async function saveVideoSettingsAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    await saveVideoSettings(await requireAuth(), formToObject(fd));
    revalidatePath("/painel/empresa");
    return { ok: true, message: fd.get("remove") === "1" ? "Proteção de vídeo desligada." : "Proteção de vídeo salva." };
  } catch (e) { return toActionState(e); }
}
