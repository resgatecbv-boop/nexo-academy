import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as courses from "@/server/courses";
import * as content from "@/server/content";
import * as learning from "@/server/learning";
import * as media from "@/server/media";
import { signedFileUrl, verifySignedUrl } from "@/lib/signed-url";
import { makeCompany, makeUser, uid } from "./helpers";
import type { AuthContext } from "@/lib/rbac/context";

const courseInput = (o: Record<string, string> = {}) => ({ title: `Curso ${uid()}`, code: `C-${uid().toUpperCase()}`, modality: "ONLINE", level: "INICIANTE", ...o });

/** Curso publicado com 2 aulas de texto; a 2ª depende da 1ª. */
async function setupCourse(manager: AuthContext, opts: { price?: string } = {}) {
  const c = await courses.createCourse(manager, courseInput(opts.price ? { price: opts.price } : {}));
  const mod = await db.module.findFirstOrThrow({ where: { courseId: c!.id } });
  const l1 = await content.addLesson(manager, mod.id, "Aula 1");
  const l2 = await content.addLesson(manager, mod.id, "Aula 2");
  const i1 = await content.addItem(manager, l1.id, { type: "TEXT", body: "Conteúdo 1" });
  await content.addItem(manager, l2.id, { type: "TEXT", body: "Conteúdo 2" });
  await content.updateLesson(manager, l2.id, { title: "Aula 2", durationMinutes: "10", releaseType: "AFTER_LESSON", prerequisiteLessonId: l1.id });
  await courses.setCourseStatus(manager, c!.id, "PUBLISHED");
  return { course: c!, l1, l2, i1 };
}

const ago = (s: number) => new Date(Date.now() - s * 1000);

describe("cursos: posse e isolamento", () => {
  it("professor só gerencia os próprios cursos; outra empresa não enxerga", async () => {
    const a = await makeCompany("A"), b = await makeCompany("B");
    const { ctx: prof1 } = await makeUser({ companyId: a.id, roleKey: "teacher" });
    const { ctx: prof2 } = await makeUser({ companyId: a.id, roleKey: "teacher" });
    const { ctx: adminB } = await makeUser({ companyId: b.id, roleKey: "company_admin" });
    const c = await courses.createCourse(prof1, courseInput());
    expect(c!.ownerId).toBe(prof1.userId);
    await expect(courses.updateCourse(prof2, c!.id, courseInput({ title: "Invadido" }))).rejects.toThrow(/sob sua responsabilidade/);
    expect((await courses.listCourses(prof2)).some((x) => x.id === c!.id)).toBe(false);
    await expect(courses.getCourseForEdit(adminB, c!.id)).rejects.toThrow(/não encontrado/);
    await expect(learning.getStudentCourse(adminB, c!.id)).rejects.toThrow(/não encontrado/);
    // instrutor adicionado passa a gerenciar
    const { ctx: admin } = await makeUser({ companyId: a.id, roleKey: "company_admin" });
    await courses.setInstructors(admin, c!.id, [prof2.userId]);
    await courses.updateCourse(prof2, c!.id, courseInput({ title: "Atualizado por instrutor", code: c!.code }));
    expect((await db.course.findUniqueOrThrow({ where: { id: c!.id } })).title).toBe("Atualizado por instrutor");
  });

  it("não publica curso sem conteúdo e não exclui curso com matrículas", async () => {
    const a = await makeCompany();
    const { ctx: admin } = await makeUser({ companyId: a.id, roleKey: "company_admin" });
    const empty = await courses.createCourse(admin, courseInput());
    await expect(courses.setCourseStatus(admin, empty!.id, "PUBLISHED")).rejects.toThrow();
    const { course } = await setupCourse(admin);
    const { user: aluno } = await makeUser({ companyId: a.id });
    await learning.enrollByEmail(admin, course.id, aluno.email);
    await expect(courses.deleteCourse(admin, course.id)).rejects.toThrow();
  });

  it("duplicar copia módulos, aulas e pré-requisitos como rascunho", async () => {
    const a = await makeCompany();
    const { ctx: admin } = await makeUser({ companyId: a.id, roleKey: "company_admin" });
    const { course } = await setupCourse(admin);
    const copy = await courses.duplicateCourse(admin, course.id);
    expect(copy.status).toBe("DRAFT");
    const lessons = await db.lesson.findMany({ where: { courseId: copy.id }, orderBy: { position: "asc" } });
    expect(lessons.length).toBe(2);
    expect(lessons[1].prerequisiteLessonId).toBe(lessons[0].id);
  });
});

describe("matrículas", () => {
  it("curso gratuito aceita matrícula do aluno; pago não", async () => {
    const a = await makeCompany();
    const { ctx: admin } = await makeUser({ companyId: a.id, roleKey: "company_admin" });
    const { ctx: aluno } = await makeUser({ companyId: a.id });
    const free = await setupCourse(admin);
    const paid = await setupCourse(admin, { price: "199,90" });
    await learning.selfEnroll(aluno, free.course.id);
    await expect(learning.selfEnroll(aluno, free.course.id)).rejects.toThrow(/já está matriculada/);
    await expect(learning.selfEnroll(aluno, paid.course.id)).rejects.toThrow(/pago/);
    await expect(learning.getStudentCourse(aluno, paid.course.id)).rejects.toThrow(/não está matriculado/);
  });

  it("aluno não matricula outros nem acessa alunos do curso", async () => {
    const a = await makeCompany();
    const { ctx: admin } = await makeUser({ companyId: a.id, roleKey: "company_admin" });
    const { ctx: aluno } = await makeUser({ companyId: a.id });
    const { user: outro } = await makeUser({ companyId: a.id });
    const { course } = await setupCourse(admin);
    await expect(learning.enrollByEmail(aluno, course.id, outro.email)).rejects.toThrow(/permissão/);
    await expect(learning.listCourseStudents(aluno, course.id)).rejects.toThrow();
  });

  it("acesso expirado bloqueia o curso", async () => {
    const a = await makeCompany();
    const { ctx: admin } = await makeUser({ companyId: a.id, roleKey: "company_admin" });
    const { ctx: aluno, user } = await makeUser({ companyId: a.id });
    const { course } = await setupCourse(admin);
    const e = await learning.enrollByEmail(admin, course.id, user.email);
    await db.enrollment.update({ where: { id: e.id }, data: { expiresAt: ago(60) } });
    await expect(learning.getStudentCourse(aluno, course.id)).rejects.toThrow(/expirou/);
  });
});

describe("liberação e progresso", () => {
  it("aula com pré-requisito fica bloqueada até a anterior ser concluída; abrir não conclui", async () => {
    const a = await makeCompany();
    const { ctx: admin } = await makeUser({ companyId: a.id, roleKey: "company_admin" });
    const { ctx: aluno } = await makeUser({ companyId: a.id });
    const { course, l1, l2, i1 } = await setupCourse(admin);
    const e = await learning.selfEnroll(aluno, course.id);
    await expect(learning.openLesson(aluno, course.id, l2.id)).rejects.toThrow(/Conclua antes/);
    await learning.openLesson(aluno, course.id, l1.id);
    let view = await learning.getStudentCourse(aluno, course.id);
    expect(view.modules[0].lessons.find((l) => l.id === l1.id)!.completed).toBe(false);
    // confirmação imediata é recusada (tempo mínimo)
    await expect(learning.confirmItem(aluno, i1.id)).rejects.toThrow(/tempo/);
    await db.lessonProgress.updateMany({ where: { enrollmentId: e.id, lessonId: l1.id }, data: { startedAt: ago(30) } });
    expect((await learning.confirmItem(aluno, i1.id)).lessonCompleted).toBe(true);
    view = await learning.getStudentCourse(aluno, course.id);
    expect(view.modules[0].lessons.find((l) => l.id === l2.id)!.availability.available).toBe(true);
    expect((await db.enrollment.findUniqueOrThrow({ where: { id: e.id } })).progressPercent).toBe(50);
  });

  it("liberação por data e por dias após a matrícula", () => {
    const now = new Date("2026-12-06T12:00:00Z");
    const enr = { enrolledAt: new Date("2026-12-05T12:00:00Z") };
    const base = { releaseAt: null, releaseDays: null, prerequisiteLessonId: null };
    expect(learning.lessonAvailability({ ...base, releaseType: "DATE", releaseAt: new Date("2026-12-07T00:00:00Z") }, enr, new Set(), undefined, now).available).toBe(false);
    expect(learning.lessonAvailability({ ...base, releaseType: "DAYS_AFTER_ENROLL", releaseDays: 3 }, enr, new Set(), undefined, now).available).toBe(false);
    expect(learning.lessonAvailability({ ...base, releaseType: "DAYS_AFTER_ENROLL", releaseDays: 1 }, enr, new Set(), undefined, now).available).toBe(true);
    expect(learning.lessonAvailability({ ...base, releaseType: "IMMEDIATE" }, enr, new Set(), undefined, now).available).toBe(true);
  });

  it("vídeo: saltos não contam como assistidos e são registrados", async () => {
    const a = await makeCompany();
    const { ctx: admin } = await makeUser({ companyId: a.id, roleKey: "company_admin" });
    const { ctx: aluno } = await makeUser({ companyId: a.id });
    const { course, l1 } = await setupCourse(admin);
    const asset = await db.mediaAsset.create({ data: { companyId: a.id, kind: "VIDEO", originalName: "v.mp4", mime: "video/mp4", storageKey: "x", status: "READY", durationSeconds: 600 } });
    const item = await db.lessonItem.create({ data: { lessonId: l1.id, type: "VIDEO", assetId: asset.id, position: 9, minWatchPercent: 90 } });
    const e = await learning.selfEnroll(aluno, course.id);
    await learning.openLesson(aluno, course.id, l1.id);
    await learning.recordProgress(aluno, { itemId: item.id, position: 0, playing: true });
    // 15 s reais, avançou 20 s (ok, até 2×)
    await db.$executeRaw`UPDATE "ItemProgress" SET "updatedAt" = now() - interval '15 seconds' WHERE "itemId" = ${item.id}`;
    let r = await learning.recordProgress(aluno, { itemId: item.id, position: 20, playing: true });
    expect(r.watchedSeconds).toBe(20);
    expect(r.flagged).toBe(false);
    // salto para o fim: não conta
    await db.$executeRaw`UPDATE "ItemProgress" SET "updatedAt" = now() - interval '15 seconds' WHERE "itemId" = ${item.id}`;
    r = await learning.recordProgress(aluno, { itemId: item.id, position: 595, playing: true });
    expect(r.flagged).toBe(true);
    expect(r.watchedSeconds).toBe(20);
    expect(r.completed).toBe(false);
    expect((await db.enrollment.findUniqueOrThrow({ where: { id: e.id } })).flaggedEvents).toBe(1);
    // vídeo não pode ser concluído por confirmação manual
    await expect(learning.confirmItem(aluno, item.id)).rejects.toThrow(/automaticamente/);
  });

  it("tempo de estudo creditado tem teto por batimento", async () => {
    const a = await makeCompany();
    const { ctx: admin } = await makeUser({ companyId: a.id, roleKey: "company_admin" });
    const { ctx: aluno } = await makeUser({ companyId: a.id });
    const { course, l1, i1 } = await setupCourse(admin);
    const e = await learning.selfEnroll(aluno, course.id);
    await learning.openLesson(aluno, course.id, l1.id);
    await db.lessonProgress.updateMany({ where: { enrollmentId: e.id }, data: { lastHeartbeat: ago(3600) } });
    await learning.recordProgress(aluno, { itemId: i1.id });
    expect((await db.enrollment.findUniqueOrThrow({ where: { id: e.id } })).secondsStudied).toBeLessThanOrEqual(60);
  });

  it("sem matrícula não registra progresso", async () => {
    const a = await makeCompany();
    const { ctx: admin } = await makeUser({ companyId: a.id, roleKey: "company_admin" });
    const { ctx: intruso } = await makeUser({ companyId: a.id });
    const { i1 } = await setupCourse(admin);
    await expect(learning.recordProgress(intruso, { itemId: i1.id })).rejects.toThrow(/Matrícula/);
  });
});

describe("arquivos", () => {
  const stream = (b: Buffer) => new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new Uint8Array(b)); c.close(); } });

  it("recusa arquivo cujo conteúdo não corresponde à extensão", async () => {
    const a = await makeCompany();
    const { ctx: prof } = await makeUser({ companyId: a.id, roleKey: "teacher" });
    const up = await media.createUpload(prof, { name: "apostila.pdf", size: 20 });
    await expect(media.receiveUpload(prof, up.assetId, stream(Buffer.from("MZ executável falso")))).rejects.toThrow(/não corresponde/);
    expect((await db.mediaAsset.findUniqueOrThrow({ where: { id: up.assetId } })).status).toBe("FAILED");
  });

  it("aceita PDF real e envia para processamento; aluno não envia arquivos", async () => {
    const a = await makeCompany();
    const { ctx: prof } = await makeUser({ companyId: a.id, roleKey: "teacher" });
    const { ctx: aluno } = await makeUser({ companyId: a.id });
    const pdf = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
    const up = await media.createUpload(prof, { name: "apostila.pdf", size: pdf.length });
    expect((await media.receiveUpload(prof, up.assetId, stream(pdf))).needsProcessing).toBe(true);
    await expect(media.createUpload(aluno, { name: "x.pdf", size: 10 })).rejects.toThrow();
    await expect(media.createUpload(prof, { name: "virus.exe", size: 10 })).rejects.toThrow(/Formato não aceito/);
  });

  it("link assinado vale só para o arquivo, a variante e o prazo", () => {
    const url = new URL(signedFileUrl("asset1", "original", "user1", 60), "http://x");
    expect(verifySignedUrl("asset1", "original", url.searchParams)).toEqual({ userId: "user1" });
    expect(verifySignedUrl("asset2", "original", url.searchParams)).toBeNull();
    expect(verifySignedUrl("asset1", "download", url.searchParams)).toBeNull();
    const tampered = new URLSearchParams(url.searchParams); tampered.set("exp", String(Number(tampered.get("exp")) + 9999));
    expect(verifySignedUrl("asset1", "original", tampered)).toBeNull();
    const expired = new URL(signedFileUrl("asset1", "original", "user1", -5), "http://x");
    expect(verifySignedUrl("asset1", "original", expired.searchParams)).toBeNull();
  });
});
