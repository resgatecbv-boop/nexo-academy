"use server";

import { revalidatePath } from "next/cache";
import { toActionState, type ActionState } from "@/lib/errors";
import { requireAuth } from "@/lib/auth/current";
import { formToObject } from "@/server/validation";
import { saveTrackingSettings } from "@/server/tracking";

export async function saveTrackingSettingsAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    await saveTrackingSettings(await requireAuth(), formToObject(fd));
    revalidatePath("/painel/empresa");
    return { ok: true, message: "Pixels salvos." };
  } catch (e) { return toActionState(e); }
}
