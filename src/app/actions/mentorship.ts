"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { toActionState, type ActionState } from "@/lib/errors";
import { requireAuth } from "@/lib/auth/current";
import { formToObject } from "@/server/validation";
import * as M from "@/server/mentorship/mentors";
import * as B from "@/server/mentorship/bookings";
import * as G from "@/server/mentorship/groups";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");
const ok = (message: string, ...paths: string[]): ActionState => { for (const p of paths) revalidatePath(p); return { ok: true, message }; };

async function run(fn: () => Promise<ActionState | void>): Promise<ActionState> {
  try { return (await fn()) ?? { ok: true }; } catch (e) { return toActionState(e); }
}

// ───── mentor
export const saveProfileAction = async (_: ActionState, fd: FormData) => run(async () => {
  await M.saveMyMentorProfile(await requireAuth(), formToObject(fd));
  return ok("Perfil salvo.", "/painel/mentoria", "/painel/mentoria/perfil");
});

export const saveAvailabilityAction = async (_: ActionState, fd: FormData) => run(async () => {
  const days = fd.getAll("weekday").map(Number), starts = fd.getAll("start").map(String), ends = fd.getAll("end").map(String);
  await M.setAvailability(await requireAuth(), days.map((w, i) => ({ weekday: w, start: starts[i], end: ends[i] })).filter((s) => s.start || s.end));
  return ok("Disponibilidade salva.", "/painel/mentoria/perfil");
});

export const addBlockAction = async (_: ActionState, fd: FormData) => run(async () => {
  await M.addBlock(await requireAuth(), formToObject(fd));
  return ok("Bloqueio adicionado.", "/painel/mentoria/perfil");
});

export async function removeBlockAction(fd: FormData) {
  await M.removeBlock(await requireAuth(), str(fd, "id"));
  revalidatePath("/painel/mentoria/perfil");
}

export const savePackageAction = async (_: ActionState, fd: FormData) => run(async () => {
  await M.savePackage(await requireAuth(), str(fd, "id") || null, formToObject(fd));
  return ok("Pacote salvo.", "/painel/mentoria/pacotes");
});

export async function togglePackageAction(fd: FormData) {
  await M.setPackageActive(await requireAuth(), str(fd, "id"), str(fd, "active") === "1");
  revalidatePath("/painel/mentoria/pacotes");
}

export async function mentorStatusAction(fd: FormData) {
  await M.setMentorStatus(await requireAuth(), str(fd, "id"), str(fd, "status") === "ACTIVE" ? "ACTIVE" : "INACTIVE");
  revalidatePath("/painel/mentorias");
}

// ───── sessões individuais
export const bookAction = async (_: ActionState, fd: FormData) => {
  const r = await run(async () => { await B.bookSession(await requireAuth(), formToObject(fd)); });
  if (r?.error) return r;
  redirect("/mentorias/minhas?agendada=1");
};

export const claimFreeAction = async (_: ActionState, fd: FormData) => run(async () => {
  await B.claimFreePackage(await requireAuth(), str(fd, "packageId"));
  return ok("Sessões liberadas. Escolha um horário abaixo.", `/mentorias/${str(fd, "mentorId")}`);
});

export const cancelBookingAction = async (_: ActionState, fd: FormData) => run(async () => {
  const r = await B.cancelBooking(await requireAuth(), str(fd, "id"), str(fd, "reason"));
  return ok(r.creditReturned ? "Sessão cancelada. O crédito voltou para você." : "Sessão cancelada fora do prazo: o crédito foi consumido.", "/mentorias/minhas", "/painel/mentoria");
});

export const rescheduleAction = async (_: ActionState, fd: FormData) => {
  const r = await run(async () => { await B.rescheduleBooking(await requireAuth(), str(fd, "id"), new Date(str(fd, "startsAt"))); });
  if (r?.error) return r;
  redirect(str(fd, "back") === "mentor" ? "/painel/mentoria?remarcada=1" : "/mentorias/minhas?remarcada=1");
};

export const finishBookingAction = async (_: ActionState, fd: FormData) => run(async () => {
  await B.finishBooking(await requireAuth(), str(fd, "id"), formToObject(fd));
  return ok("Registro salvo.", "/painel/mentoria");
});

export const bookingLinkAction = async (_: ActionState, fd: FormData) => run(async () => {
  await B.setBookingLink(await requireAuth(), str(fd, "id"), str(fd, "meetingUrl"));
  return ok("Link salvo.", "/painel/mentoria");
});

export const rateAction = async (_: ActionState, fd: FormData) => run(async () => {
  await B.rateBooking(await requireAuth(), str(fd, "id"), formToObject(fd));
  return ok("Obrigado pela avaliação!", "/mentorias/minhas");
});

export const addGoalAction = async (_: ActionState, fd: FormData) => run(async () => {
  await B.addGoal(await requireAuth(), formToObject(fd));
  return ok("Meta adicionada.", "/painel/mentoria/mentorados");
});

export async function toggleGoalAction(fd: FormData) {
  await B.toggleGoal(await requireAuth(), str(fd, "id"));
  revalidatePath("/mentorias/minhas");
  revalidatePath("/painel/mentoria/mentorados");
}

// ───── grupos
export const saveGroupAction = async (_: ActionState, fd: FormData) => {
  let id: string;
  try { id = await G.saveGroup(await requireAuth(), str(fd, "id") || null, formToObject(fd)); } catch (e) { return toActionState(e); }
  if (str(fd, "id")) return ok("Grupo salvo.", `/mentorias/grupos/${id}`);
  redirect(`/mentorias/grupos/${id}`);
};

export async function groupStatusAction(fd: FormData) {
  await G.setGroupStatus(await requireAuth(), str(fd, "id"), str(fd, "status") as "OPEN");
  revalidatePath(`/mentorias/grupos/${str(fd, "id")}`);
}

export const groupStatusFormAction = async (_: ActionState, fd: FormData) => run(async () => {
  await G.setGroupStatus(await requireAuth(), str(fd, "id"), str(fd, "status") as "OPEN");
  return ok("Situação do grupo atualizada.", `/mentorias/grupos/${str(fd, "id")}`);
});

export const addGroupSessionAction = async (_: ActionState, fd: FormData) => run(async () => {
  await G.addGroupSession(await requireAuth(), str(fd, "groupId"), formToObject(fd));
  return ok("Encontro agendado.", `/mentorias/grupos/${str(fd, "groupId")}`);
});

export const updateGroupSessionAction = async (_: ActionState, fd: FormData) => run(async () => {
  await G.updateGroupSession(await requireAuth(), str(fd, "sessionId"), formToObject(fd));
  return ok("Encontro atualizado.", `/mentorias/grupos/${str(fd, "groupId")}`);
});

export async function deleteGroupSessionAction(fd: FormData) {
  await G.deleteGroupSession(await requireAuth(), str(fd, "sessionId"));
  revalidatePath(`/mentorias/grupos/${str(fd, "groupId")}`);
}

export const attendanceAction = async (_: ActionState, fd: FormData) => run(async () => {
  await G.markAttendance(await requireAuth(), str(fd, "sessionId"), fd.getAll("present").map(String));
  return ok("Presença registrada.", `/mentorias/grupos/${str(fd, "groupId")}`);
});

export const joinGroupAction = async (_: ActionState, fd: FormData) => run(async () => {
  await G.joinFreeGroup(await requireAuth(), str(fd, "groupId"));
  return ok("Você entrou no grupo.", `/mentorias/grupos/${str(fd, "groupId")}`);
});

export async function removeMemberAction(fd: FormData) {
  await G.removeMember(await requireAuth(), str(fd, "groupId"), str(fd, "userId"));
  revalidatePath(`/mentorias/grupos/${str(fd, "groupId")}`);
}

export const postAction = async (_: ActionState, fd: FormData) => run(async () => {
  await G.postToGroup(await requireAuth(), str(fd, "groupId"), formToObject(fd));
  return ok("Publicado.", `/mentorias/grupos/${str(fd, "groupId")}`);
});

export async function deletePostAction(fd: FormData) {
  await G.deletePost(await requireAuth(), str(fd, "postId"));
  revalidatePath(`/mentorias/grupos/${str(fd, "groupId")}`);
}
