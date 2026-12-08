"use server";

import { revalidatePath } from "next/cache";
import { toActionState, type ActionState } from "@/lib/errors";
import { requireAuth } from "@/lib/auth/current";
import { formToObject } from "@/server/validation";
import * as C from "@/server/community";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");
const done = () => revalidatePath("/comunidade");

export async function communityPostAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    await C.createPost(await requireAuth(), formToObject(fd));
    done();
    return { ok: true, message: fd.get("parentId") ? "Comentário publicado." : "Publicado." };
  } catch (e) { return toActionState(e); }
}

export async function communityLikeAction(fd: FormData) {
  await C.toggleLike(await requireAuth(), str(fd, "postId"));
  done();
}

export async function communityDeleteAction(fd: FormData) {
  await C.deletePost(await requireAuth(), str(fd, "postId"));
  done();
}

export async function communityModerateAction(fd: FormData) {
  const action = str(fd, "action");
  if (action !== "pin" && action !== "unpin" && action !== "hide" && action !== "unhide") return;
  await C.moderatePost(await requireAuth(), str(fd, "postId"), action);
  done();
}

export async function communityToggleAction(fd: FormData) {
  await C.setCommunityEnabled(await requireAuth(), str(fd, "enabled") === "true");
  done();
}
