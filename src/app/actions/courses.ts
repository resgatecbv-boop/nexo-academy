"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { toActionState, type ActionState } from "@/lib/errors";
import { requireAuth } from "@/lib/auth/current";
import * as courses from "@/server/courses";
import * as content from "@/server/content";
import * as learning from "@/server/learning";
import * as media from "@/server/media";
import { formToObject } from "@/server/validation";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");

// ----- cursos

export async function createCourseAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let id: string;
  try {
    const ctx = await requireAuth();
    id = (await courses.createCourse(ctx, formToObject(fd))).id;
  } catch (e) { return toActionState(e); }
  redirect(`/painel/cursos/${id}/conteudo?novo=1`);
}

export async function updateCourseAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await courses.updateCourse(ctx, str(fd, "courseId"), formToObject(fd));
    await courses.setInstructors(ctx, str(fd, "courseId"), fd.getAll("instructors").map(String));
    revalidatePath(`/painel/cursos/${str(fd, "courseId")}`, "layout");
    return { ok: true, message: "Curso salvo." };
  } catch (e) { return toActionState(e); }
}

export async function courseStatusAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    const s = str(fd, "status");
    if (s === "PUBLISHED" && str(fd, "confirm") !== "on") return { error: "Marque a confirmação de que você revisou o curso." };
    await courses.setCourseStatus(ctx, str(fd, "courseId"), s === "PUBLISHED" ? "PUBLISHED" : s === "ARCHIVED" ? "ARCHIVED" : "DRAFT");
    revalidatePath(`/painel/cursos/${str(fd, "courseId")}`, "layout");
    return { ok: true, message: s === "PUBLISHED" ? "Curso publicado." : s === "ARCHIVED" ? "Curso arquivado." : "Curso voltou para rascunho." };
  } catch (e) { return toActionState(e); }
}

export async function requestApprovalAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await courses.requestApproval(ctx, str(fd, "courseId"));
    revalidatePath(`/painel/cursos/${str(fd, "courseId")}`, "layout");
    return { ok: true, message: "Curso enviado para aprovação." };
  } catch (e) { return toActionState(e); }
}

export async function returnCourseAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await courses.returnForChanges(ctx, str(fd, "courseId"), fd.get("note"));
    revalidatePath(`/painel/cursos/${str(fd, "courseId")}`, "layout");
    return { ok: true, message: "Curso devolvido para ajustes." };
  } catch (e) { return toActionState(e); }
}

export async function duplicateCourseAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let id: string;
  try {
    const ctx = await requireAuth();
    id = (await courses.duplicateCourse(ctx, str(fd, "courseId"))).id;
  } catch (e) { return toActionState(e); }
  redirect(`/painel/cursos/${id}?duplicado=1`);
}

export async function deleteCourseAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await courses.deleteCourse(ctx, str(fd, "courseId"));
  } catch (e) { return toActionState(e); }
  redirect("/painel/cursos");
}

// ----- categorias

export async function createCategoryAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await courses.createCategory(ctx, formToObject(fd));
    revalidatePath("/painel/categorias");
    return { ok: true, message: "Categoria criada." };
  } catch (e) { return toActionState(e); }
}

export async function renameCategoryAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await courses.renameCategory(ctx, str(fd, "id"), str(fd, "name"));
    revalidatePath("/painel/categorias");
    return { ok: true, message: "Categoria renomeada." };
  } catch (e) { return toActionState(e); }
}

export async function deleteCategoryAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await courses.deleteCategory(ctx, str(fd, "id"));
    revalidatePath("/painel/categorias");
    return { ok: true, message: "Categoria excluída." };
  } catch (e) { return toActionState(e); }
}

// ----- conteúdo

export async function addModuleAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await content.addModule(ctx, str(fd, "courseId"), str(fd, "title"));
    revalidatePath(`/painel/cursos/${str(fd, "courseId")}/conteudo`);
    return { ok: true };
  } catch (e) { return toActionState(e); }
}

export async function updateModuleAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await content.updateModule(ctx, str(fd, "moduleId"), { title: fd.get("title"), description: fd.get("description") ?? undefined });
    revalidatePath(`/painel/cursos/${str(fd, "courseId")}/conteudo`);
    return { ok: true };
  } catch (e) { return toActionState(e); }
}

export async function deleteModuleAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await content.deleteModule(ctx, str(fd, "moduleId"));
    revalidatePath(`/painel/cursos/${str(fd, "courseId")}/conteudo`);
    return { ok: true };
  } catch (e) { return toActionState(e); }
}

export async function addLessonAction(_: ActionState, fd: FormData): Promise<ActionState> {
  let id: string, courseId: string;
  try {
    const ctx = await requireAuth();
    const l = await content.addLesson(ctx, str(fd, "moduleId"), str(fd, "title"));
    id = l.id; courseId = l.courseId;
  } catch (e) { return toActionState(e); }
  redirect(`/painel/cursos/${courseId}/aulas/${id}`);
}

export async function reorderOutlineAction(courseId: string, outline: { moduleId: string; lessonIds: string[] }[]): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await content.reorderOutline(ctx, courseId, outline);
    revalidatePath(`/painel/cursos/${courseId}/conteudo`);
    return { ok: true };
  } catch (e) { return toActionState(e); }
}

export async function updateLessonAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await content.updateLesson(ctx, str(fd, "lessonId"), formToObject(fd));
    revalidatePath(`/painel/cursos/${str(fd, "courseId")}`, "layout");
    return { ok: true, message: "Aula salva." };
  } catch (e) { return toActionState(e); }
}

export async function deleteLessonAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await content.deleteLesson(ctx, str(fd, "lessonId"));
  } catch (e) { return toActionState(e); }
  redirect(`/painel/cursos/${str(fd, "courseId")}/conteudo`);
}

export async function addItemAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await content.addItem(ctx, str(fd, "lessonId"), formToObject(fd));
    revalidatePath(`/painel/cursos/${str(fd, "courseId")}/aulas/${str(fd, "lessonId")}`);
    return { ok: true, message: "Conteúdo adicionado." };
  } catch (e) { return toActionState(e); }
}

export async function updateItemAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await content.updateItem(ctx, str(fd, "itemId"), formToObject(fd));
    revalidatePath(`/painel/cursos/${str(fd, "courseId")}/aulas/${str(fd, "lessonId")}`);
    return { ok: true, message: "Salvo." };
  } catch (e) { return toActionState(e); }
}

export async function moveItemAction(fd: FormData) {
  const ctx = await requireAuth();
  await content.moveItem(ctx, str(fd, "itemId"), str(fd, "dir") === "up" ? "up" : "down");
  revalidatePath(`/painel/cursos/${str(fd, "courseId")}/aulas/${str(fd, "lessonId")}`);
}

export async function deleteItemAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await content.deleteItem(ctx, str(fd, "itemId"));
    revalidatePath(`/painel/cursos/${str(fd, "courseId")}/aulas/${str(fd, "lessonId")}`);
    return { ok: true };
  } catch (e) { return toActionState(e); }
}

export async function deleteAssetAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await media.deleteAsset(ctx, str(fd, "assetId"));
    revalidatePath("/painel/biblioteca");
    return { ok: true, message: "Arquivo excluído." };
  } catch (e) { return toActionState(e); }
}

// ----- matrículas

export async function enrollAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await learning.enrollByEmail(ctx, str(fd, "courseId"), fd.get("email"), { renew: str(fd, "renew") === "on" });
    revalidatePath(`/painel/cursos/${str(fd, "courseId")}/alunos`);
    return { ok: true, message: "Matrícula realizada." };
  } catch (e) { return toActionState(e); }
}

export async function cancelEnrollmentAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await learning.cancelEnrollment(ctx, str(fd, "enrollmentId"));
    revalidatePath(`/painel/cursos/${str(fd, "courseId")}/alunos`);
    return { ok: true, message: "Matrícula cancelada." };
  } catch (e) { return toActionState(e); }
}

export async function selfEnrollAction(_: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const ctx = await requireAuth();
    await learning.selfEnroll(ctx, str(fd, "courseId"), { renew: str(fd, "renew") === "on" });
  } catch (e) { return toActionState(e); }
  redirect(`/aprender/${str(fd, "courseId")}`);
}
