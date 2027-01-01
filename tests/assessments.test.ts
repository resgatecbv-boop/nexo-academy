import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { testOutbox } from "@/lib/mail";
import * as courses from "@/server/courses";
import * as content from "@/server/content";
import * as learning from "@/server/learning";
import * as A from "@/server/assessments";
import * as C from "@/server/certificates";
import { makeCompany, makeUser, uid } from "./helpers";
import type { AuthContext } from "@/lib/rbac/context";

const ago = (s: number) => new Date(Date.now() - s * 1000);

async function course(manager: AuthContext, extra: Record<string, string> = {}, approver = manager) {
  const c = await courses.createCourse(manager, { title: `Curso ${uid()}`, code: `C-${uid().toUpperCase()}`, modality: "ONLINE", level: "INICIANTE", workloadHours: "8", price: "0", syllabus: "1. Teoria do fogo\n2. Extintores", ...extra });
  const mod = await db.module.findFirstOrThrow({ where: { courseId: c!.id } });
  const l = await content.addLesson(manager, mod.id, "Aula 1");
  const item = await content.addItem(manager, l.id, { type: "TEXT", body: "Conteúdo" });
  await courses.setCourseStatus(approver, c!.id, "PUBLISHED");
  return { course: c!, lesson: l, item };
}

const q = (statement: string, correct: number, n = 4) => ({
  type: "SINGLE", statement, ...Object.fromEntries(Array.from({ length: n }, (_, i) => [`opt${i}`, `Alternativa ${i}`])), correct: String(correct),
});

async function finishContent(aluno: AuthContext, courseId: string, lessonId: string, itemId: string) {
  const e = await learning.selfEnroll(aluno, courseId).catch(async () => db.enrollment.findUniqueOrThrow({ where: { userId_courseId_archiveKey: { userId: aluno.userId, courseId, archiveKey: "" } } }));
  await learning.openLesson(aluno, courseId, lessonId);
  await db.lessonProgress.updateMany({ where: { enrollmentId: e.id }, data: { startedAt: ago(60) } });
  await learning.confirmItem(aluno, itemId);
  return e;
}

/** Responde a tentativa com o gabarito (ou errado) e envia. */
async function answer(aluno: AuthContext, attemptId: string, right: boolean) {
  const a = await db.examAttempt.findUniqueOrThrow({ where: { id: attemptId } });
  for (const qid of a.questionIds) {
    const opts = await db.questionOption.findMany({ where: { questionId: qid } });
    const pick = right ? opts.filter((o) => o.correct) : [opts.find((o) => !o.correct)!];
    await A.saveAnswer(aluno, attemptId, { questionId: qid, optionIds: pick.map((o) => o.id) });
  }
  return A.submitAttempt(aluno, attemptId);
}

describe("questões", () => {
  it("valida gabarito por tipo", () => {
    expect(() => A.parseQuestion({ type: "SINGLE", statement: "Enunciado ok", opt0: "a", opt1: "b" })).toThrow(/exatamente uma/);
    expect(() => A.parseQuestion({ type: "SINGLE", statement: "Enunciado ok", opt0: "a", correct: "0" })).toThrow(/2 alternativas/);
    expect(() => A.parseQuestion({ type: "MULTIPLE", statement: "Enunciado ok", opt0: "a", opt1: "b" })).toThrow(/pelo menos uma/);
    expect(() => A.parseQuestion({ type: "TRUE_FALSE", statement: "Enunciado ok" })).toThrow(/verdadeira ou falsa/);
    const tf = A.parseQuestion({ type: "TRUE_FALSE", statement: "Água apaga fogo classe C", tfAnswer: "false" });
    expect(tf.options.find((o) => o.correct)?.text).toBe("Falso");
    const m = A.parseQuestion({ type: "MULTIPLE", statement: "Enunciado ok", opt0: "a", opt1: "b", opt2: "c", correct0: "on", correct2: "on" });
    expect(m.options.filter((o) => o.correct).length).toBe(2);
  });

  it("professor não edita questões de curso alheio", async () => {
    const co = await makeCompany();
    const { ctx: p1 } = await makeUser({ companyId: co.id, roleKey: "teacher" });
    const { ctx: p2 } = await makeUser({ companyId: co.id, roleKey: "teacher" });
    const { ctx: admin } = await makeUser({ companyId: co.id, roleKey: "company_admin" });
    const { course: c } = await course(p1, {}, admin);
    await expect(A.createQuestion(p2, c.id, q("Pergunta alheia", 0))).rejects.toThrow(/responsabilidade/);
    await expect(A.listQuestions(p2, c.id)).rejects.toThrow();
  });
});

describe("provas", () => {
  it("fluxo completo: liberação por progresso, gabarito oculto, correção no servidor e limite de tentativas", async () => {
    const co = await makeCompany();
    const { ctx: admin } = await makeUser({ companyId: co.id, roleKey: "company_admin" });
    const { ctx: aluno } = await makeUser({ companyId: co.id });
    const { course: c, lesson, item } = await course(admin);
    const q1 = await A.createQuestion(admin, c.id, q("Qual a classe do fogo em papel?", 0));
    const q2 = await A.createQuestion(admin, c.id, q("Qual agente para classe C?", 2));
    const exam = await A.createExam(admin, c.id, { title: "Prova final", kind: "FINAL", maxAttempts: "2", minProgressPercent: "100", timeLimitMinutes: "10", showAnswers: "on", shuffle: "on" });
    await expect(A.setExamStatus(admin, exam.id, "PUBLISHED")).rejects.toThrow(/Adicione questões/);
    await A.setExamQuestions(admin, exam.id, [{ questionId: q1.id, points: 1 }, { questionId: q2.id, points: 3 }]);
    await A.setExamStatus(admin, exam.id, "PUBLISHED");

    await learning.selfEnroll(aluno, c.id);
    await expect(A.startAttempt(aluno, exam.id)).rejects.toThrow(/100%/);
    await finishContent(aluno, c.id, lesson.id, item.id);

    const t1 = await A.startAttempt(aluno, exam.id);
    expect((await A.startAttempt(aluno, exam.id)).id).toBe(t1.id); // retoma a mesma tentativa
    const view = await A.getAttempt(aluno, t1.id);
    expect(JSON.stringify(view.questions)).not.toContain("isCorrect");
    expect(view.questions.every((x) => x.correct === null)).toBe(true);
    await expect(A.saveAnswer(aluno, t1.id, { questionId: q1.id, optionIds: ["opcao-falsa"] })).rejects.toThrow(/inválida/);

    // acerta só a questão de peso 1 → 25%
    const o1 = await db.questionOption.findFirstOrThrow({ where: { questionId: q1.id, correct: true } });
    await A.saveAnswer(aluno, t1.id, { questionId: q1.id, optionIds: [o1.id] });
    const r1 = await A.submitAttempt(aluno, t1.id);
    expect(r1.score).toBe(25);
    expect(r1.passed).toBe(false);
    await expect(A.saveAnswer(aluno, t1.id, { questionId: q2.id, optionIds: [] })).rejects.toThrow(/encerrada/);
    const after = await A.getAttempt(aluno, t1.id);
    expect(after.questions.some((x) => x.options.some((o) => "isCorrect" in o))).toBe(true);

    const t2 = await A.startAttempt(aluno, exam.id);
    const r2 = await answer(aluno, t2.id, true);
    expect(r2.score).toBe(100);
    await expect(A.startAttempt(aluno, exam.id)).rejects.toThrow(/aprovado|tentativas/);
    const other = await makeUser({ companyId: co.id });
    await expect(A.getAttempt(other.ctx, t2.id)).rejects.toThrow(/não encontrada/);
  });

  it("tempo esgotado: tentativa é corrigida como expirada", async () => {
    const co = await makeCompany();
    const { ctx: admin } = await makeUser({ companyId: co.id, roleKey: "company_admin" });
    const { ctx: aluno } = await makeUser({ companyId: co.id });
    const { course: c } = await course(admin);
    const q1 = await A.createQuestion(admin, c.id, q("Pergunta", 1));
    const exam = await A.createExam(admin, c.id, { title: "Quiz", kind: "QUIZ", maxAttempts: "3", minProgressPercent: "0", timeLimitMinutes: "1" });
    await A.setExamQuestions(admin, exam.id, [{ questionId: q1.id, points: 1 }]);
    await A.setExamStatus(admin, exam.id, "PUBLISHED");
    await learning.selfEnroll(aluno, c.id);
    const t = await A.startAttempt(aluno, exam.id);
    await db.examAttempt.update({ where: { id: t.id }, data: { deadline: ago(120) } });
    await expect(A.saveAnswer(aluno, t.id, { questionId: q1.id, optionIds: [] })).rejects.toThrow(/tempo/);
    const v = await A.getAttempt(aluno, t.id);
    expect(v.attempt.status).toBe("EXPIRED");
    expect(v.attempt.score).toBe(0);
  });
});

describe("conclusão e certificado", () => {
  it("exige conteúdo, prova final e prática; emite certificado validável; revogação aparece na validação", async () => {
    const co = await makeCompany();
    const { ctx: admin } = await makeUser({ companyId: co.id, roleKey: "company_admin" });
    const { ctx: instr } = await makeUser({ companyId: co.id, roleKey: "instructor" });
    const { ctx: outroInstr } = await makeUser({ companyId: co.id, roleKey: "instructor" });
    const { ctx: aluno } = await makeUser({ companyId: co.id });
    const { course: c, lesson, item } = await course(admin, { requiresPractical: "on", certificateEnabled: "on", certificateValidityMonths: "12", minGrade: "60" });
    await courses.setInstructors(admin, c.id, [instr.userId]);
    const q1 = await A.createQuestion(admin, c.id, q("Pergunta", 3));
    const exam = await A.createExam(admin, c.id, { title: "Final", kind: "FINAL", maxAttempts: "2", minProgressPercent: "100" });
    await A.setExamQuestions(admin, exam.id, [{ questionId: q1.id, points: 1 }]);
    await A.setExamStatus(admin, exam.id, "PUBLISHED");

    const e = await finishContent(aluno, c.id, lesson.id, item.id);
    let en = await db.enrollment.findUniqueOrThrow({ where: { id: e.id } });
    expect(en.progressPercent).toBe(100);
    expect(en.status).toBe("ACTIVE"); // falta prova e prática

    await answer(aluno, (await A.startAttempt(aluno, exam.id)).id, true);
    en = await db.enrollment.findUniqueOrThrow({ where: { id: e.id } });
    expect(en.status).toBe("ACTIVE"); // falta prática

    await expect(A.recordPractical(aluno, e.id, { result: "PASSED" })).rejects.toThrow();
    await expect(A.recordPractical(outroInstr, e.id, { result: "PASSED" })).rejects.toThrow(/não pode avaliar/);
    await A.recordPractical(instr, e.id, { result: "FAILED", notes: "Refazer manuseio do extintor" });
    expect((await db.enrollment.findUniqueOrThrow({ where: { id: e.id } })).status).toBe("ACTIVE");
    await A.recordPractical(instr, e.id, { result: "PASSED", score: "90" });
    en = await db.enrollment.findUniqueOrThrow({ where: { id: e.id } });
    expect(en.status).toBe("COMPLETED");

    const cert = await db.certificate.findUniqueOrThrow({ where: { enrollmentId: e.id } });
    expect(cert.code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(cert.grade).toBe(100);
    expect(cert.expiresAt!.getTime()).toBeGreaterThan(Date.now() + 360 * 86_400_000);
    expect(testOutbox.some((m) => m.subject.includes("Seu certificado"))).toBe(true);
    expect((await C.issueCertificate(e.id, 50)).id).toBe(cert.id); // idempotente

    const v = await C.verifyCertificate(cert.code.toLowerCase().replaceAll("-", ""));
    expect(v?.state).toBe("VALID");
    expect(JSON.stringify(v)).not.toContain("@"); // sem e-mail na validação pública
    const pdf = await C.certificatePdf(cert.code);
    expect(Buffer.from(pdf!.bytes.slice(0, 5)).toString()).toBe("%PDF-");
    expect((await PDFDocument.load(pdf!.bytes)).getPageCount()).toBe(2); // frente e verso

    // Assinaturas: entram só nos certificados emitidos depois; o já emitido não muda.
    await C.saveSettings(admin, { signerName: "Responsável Fictício", secondSignerName: "Diretora Fictícia", secondSignerTitle: "Diretora Geral", bodyText: "Certificamos que {aluno}, fez {curso}. ".repeat(20) });
    expect((await db.certificate.findUniqueOrThrow({ where: { id: cert.id } })).secondSignerName).toBeNull();
    await db.certificateSettings.update({ where: { companyId: co.id }, data: { nexoArt: true } });
    await db.certificate.update({ where: { id: cert.id }, data: { studentName: "Łukasz Ñandú 😀", secondSignerName: "Diretora Fictícia", syllabus: Array.from({ length: 120 }, (_, i) => `- Tema ${i + 1}`).join("\n") } });
    expect((await PDFDocument.load((await C.certificatePdf(cert.code))!.bytes)).getPageCount()).toBeGreaterThan(3);

    await expect(C.revokeCertificate(aluno, cert.id, "Fraude comprovada")).rejects.toThrow();
    await C.revokeCertificate(admin, cert.id, "Emitido por engano");
    expect((await C.verifyCertificate(cert.code))?.state).toBe("REVOKED");
    expect(await C.verifyCertificate("AAAA-BBBB-CCCC")).toBeNull();
  });

  it("certificado vencendo gera um aviso por e-mail, uma única vez", async () => {
    const co = await makeCompany();
    const { ctx: admin } = await makeUser({ companyId: co.id, roleKey: "company_admin" });
    const { ctx: aluno, user } = await makeUser({ companyId: co.id });
    const { course: c, lesson, item } = await course(admin, { certificateEnabled: "on", certificateValidityMonths: "12" });
    const e = await finishContent(aluno, c.id, lesson.id, item.id);
    const cert = await db.certificate.findUniqueOrThrow({ where: { enrollmentId: e.id } });
    await db.certificate.update({ where: { id: cert.id }, data: { expiresAt: new Date(Date.now() + 10 * 86_400_000) } });
    const before = testOutbox.filter((m) => m.to === user.email && m.subject.includes("vence em breve")).length;
    await C.notifyExpiring();
    await C.notifyExpiring();
    expect(testOutbox.filter((m) => m.to === user.email && m.subject.includes("vence em breve")).length).toBe(before + 1);
    await db.certificate.update({ where: { id: cert.id }, data: { expiresAt: ago(10) } });
    expect((await C.verifyCertificate(cert.code))?.state).toBe("EXPIRED");
  });
});
