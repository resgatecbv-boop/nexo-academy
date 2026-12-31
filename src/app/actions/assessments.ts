"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { toActionState, type ActionState } from "@/lib/errors";
import { requireAuth } from "@/lib/auth/current";
import * as A from "@/server/assessments";
import * as C from "@/server/certificates";
import { formToObject } from "@/server/validation";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");
const base = (fd: FormData) => `/painel/cursos/${str(fd, "courseId")}/avaliacoes`;

// ----- questões
export async function createQuestionAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await A.createQuestion(ctx, str(fd, "courseId"), formToObject(fd));
    revalidatePath(base(fd));
    return { ok: true, message: "Questão adicionada ao banco." };
  } catch (e) { return toActionState(e); }
}

export async function updateQuestionAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await A.updateQuestion(ctx, str(fd, "questionId"), formToObject(fd));
  } catch (e) { return toActionState(e); }
  redirect(`${base(fd)}?questao=salva`);
}

export async function toggleQuestionAction(fd: FormData) {
  const ctx = await requireAuth();
  await A.setQuestionActive(ctx, str(fd, "questionId"), str(fd, "active") === "1");
  revalidatePath(base(fd));
}

// ----- provas
export async function createExamAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let id: string;
  try {
    const ctx = await requireAuth();
    id = (await A.createExam(ctx, str(fd, "courseId"), formToObject(fd))).id;
  } catch (e) { return toActionState(e); }
  redirect(`${base(fd)}/${id}`);
}

export async function updateExamAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await A.updateExam(ctx, str(fd, "examId"), formToObject(fd));
    revalidatePath(`${base(fd)}/${str(fd, "examId")}`);
    return { ok: true, message: "Configurações salvas." };
  } catch (e) { return toActionState(e); }
}

export async function examQuestionsAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    const items = fd.getAll("q").map(String).map((questionId) => ({ questionId, points: Number(fd.get(`pts_${questionId}`) || 1) }));
    await A.setExamQuestions(ctx, str(fd, "examId"), items);
    revalidatePath(`${base(fd)}/${str(fd, "examId")}`);
    return { ok: true, message: `${items.length} questão(ões) na prova.` };
  } catch (e) { return toActionState(e); }
}

export async function examStatusAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    const s = str(fd, "status");
    await A.setExamStatus(ctx, str(fd, "examId"), s === "PUBLISHED" ? "PUBLISHED" : s === "ARCHIVED" ? "ARCHIVED" : "DRAFT");
    revalidatePath(`${base(fd)}/${str(fd, "examId")}`);
    return { ok: true, message: s === "PUBLISHED" ? "Prova publicada." : s === "ARCHIVED" ? "Prova arquivada." : "Prova em rascunho." };
  } catch (e) { return toActionState(e); }
}

export async function deleteExamAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await A.deleteExam(ctx, str(fd, "examId"));
  } catch (e) { return toActionState(e); }
  redirect(base(fd));
}

// ----- aluno
export async function startAttemptAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let id: string;
  try {
    const ctx = await requireAuth();
    id = (await A.startAttempt(ctx, str(fd, "examId"))).id;
  } catch (e) { return toActionState(e); }
  redirect(`/aprender/prova/${id}`);
}

export async function saveAnswerAction(attemptId: string, questionId: string, optionIds: string[]): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await A.saveAnswer(ctx, attemptId, { questionId, optionIds });
    return { ok: true };
  } catch (e) { return toActionState(e); }
}

export async function submitAttemptAction(attemptId: string): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await A.submitAttempt(ctx, attemptId);
    revalidatePath(`/aprender/prova/${attemptId}`);
    return { ok: true };
  } catch (e) { return toActionState(e); }
}

// ----- prática
export async function practicalAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await A.recordPractical(ctx, str(fd, "enrollmentId"), formToObject(fd));
    revalidatePath(`/painel/cursos/${str(fd, "courseId")}/alunos`);
    return { ok: true, message: "Avaliação prática registrada." };
  } catch (e) { return toActionState(e); }
}

export async function attendanceAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await A.recordAttendance(ctx, str(fd, "enrollmentId"), formToObject(fd));
    revalidatePath(`/painel/cursos/${str(fd, "courseId")}/alunos`);
    return { ok: true, message: "Frequência registrada." };
  } catch (e) { return toActionState(e); }
}

// ----- certificados
export async function revokeCertificateAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await C.revokeCertificate(ctx, str(fd, "id"), fd.get("reason"));
    revalidatePath("/painel/certificados");
    return { ok: true, message: "Certificado revogado. A validação pública já mostra a revogação." };
  } catch (e) { return toActionState(e); }
}

export async function certificateSettingsAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await C.saveSettings(ctx, formToObject(fd));
    return { ok: true, message: "Modelo salvo. Vale para os próximos certificados emitidos." };
  } catch (e) { return toActionState(e); }
}

export async function validateCodeAction(fd: FormData) {
  const code = C.normalizeCode(str(fd, "code"));
  redirect(code ? `/validar/${code}` : "/validar?invalido=1");
}
