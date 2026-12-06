"use server";

import { redirect } from "next/navigation";
import type { ActionState } from "@/lib/errors";
import { requestMeta } from "@/lib/auth/current";
import { verifyEmail } from "@/server/auth";

export async function confirmEmailAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const ok = await verifyEmail(String(fd.get("token") ?? ""), await requestMeta());
  if (!ok) return { error: "Link inválido ou expirado." };
  redirect("/entrar?confirmado=1");
}
