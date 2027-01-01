"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { toActionState, type ActionState } from "@/lib/errors";
import { requireAuth } from "@/lib/auth/current";
import { askTutor, deleteConversation, type TutorSource } from "@/server/ai/tutor";
import { askAdmin } from "@/server/ai/admin-assistant";
import { askTeamAgent } from "@/server/ai/team";
import { reindexCourseAsManager } from "@/server/ai/knowledge";
import { applyCourseDraft, applyQuestionsDraft, discardDraft, generateCourseDraft, generateQuestionsDraft } from "@/server/ai/authoring";
import { saveAiSettings } from "@/server/ai/governance";
import { formToObject } from "@/server/validation";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");

export type ChatResult = { ok: true; conversationId: string; answer: string; sources: (TutorSource & { url?: string })[]; testMode: boolean } | { ok: false; error: string };

function chatError(e: unknown): ChatResult {
  return { ok: false, error: toActionState(e)?.error ?? "Não foi possível obter a resposta." };
}

export async function askTutorAction(input: { courseId: string; conversationId?: string; lessonId?: string; action?: string; message: string }): Promise<ChatResult> {
  try {
    const ctx = await requireAuth();
    return { ok: true, ...(await askTutor(ctx, input)) };
  } catch (e) { return chatError(e); }
}

export async function askAdminAction(input: { conversationId?: string; message: string }): Promise<ChatResult> {
  try {
    const ctx = await requireAuth();
    return { ok: true, ...(await askAdmin(ctx, input)) };
  } catch (e) { return chatError(e); }
}

export async function askTeamAgentAction(input: { agent: string; conversationId?: string; message: string }): Promise<ChatResult> {
  try {
    const ctx = await requireAuth();
    return { ok: true, ...(await askTeamAgent(ctx, input)) };
  } catch (e) { return chatError(e); }
}

export async function deleteConversationAction(fd: FormData) {
  const ctx = await requireAuth();
  await deleteConversation(ctx, str(fd, "conversationId"));
  const back = str(fd, "back");
  redirect(back.startsWith("/") ? back : "/aprender");
}

export async function reindexCourseAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    const n = await reindexCourseAsManager(ctx, str(fd, "courseId"));
    revalidatePath(`/painel/cursos/${str(fd, "courseId")}`, "layout");
    return { ok: true, message: `Base de conhecimento atualizada: ${n} trecho(s) indexado(s).` };
  } catch (e) { return toActionState(e); }
}

export async function generateCourseAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let id: string;
  try {
    const ctx = await requireAuth();
    id = (await generateCourseDraft(ctx, formToObject(fd))).id;
  } catch (e) { return toActionState(e); }
  redirect(`/painel/ia/criar-curso/${id}`);
}

export async function applyCourseDraftAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let courseId: string;
  try {
    const ctx = await requireAuth();
    courseId = (await applyCourseDraft(ctx, str(fd, "draftId"), { code: str(fd, "code"), payload: null })).id;
  } catch (e) { return toActionState(e); }
  redirect(`/painel/cursos/${courseId}/conteudo?ia=1`);
}

export async function discardDraftAction(fd: FormData) {
  const ctx = await requireAuth();
  const d = await discardDraft(ctx, str(fd, "draftId"));
  redirect(d.kind === "COURSE" ? "/painel/ia/criar-curso" : `/painel/cursos/${d.courseId}/avaliacoes`);
}

export async function generateQuestionsAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let id: string;
  const courseId = str(fd, "courseId");
  try {
    const ctx = await requireAuth();
    id = (await generateQuestionsDraft(ctx, courseId, formToObject(fd))).id;
  } catch (e) { return toActionState(e); }
  redirect(`/painel/cursos/${courseId}/avaliacoes/ia/${id}`);
}

export async function applyQuestionsAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let r: { courseId: string; count: number };
  try {
    const ctx = await requireAuth();
    r = await applyQuestionsDraft(ctx, str(fd, "draftId"), fd.getAll("q").map((v) => Number(v)));
  } catch (e) { return toActionState(e); }
  redirect(`/painel/cursos/${r.courseId}/avaliacoes?ia=${r.count}`);
}

export async function aiSettingsAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await saveAiSettings(ctx, fd);
    revalidatePath("/painel/ia/configuracoes");
    return { ok: true, message: "Configurações de IA salvas." };
  } catch (e) { return toActionState(e); }
}
