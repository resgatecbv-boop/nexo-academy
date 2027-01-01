import { randomInt } from "node:crypto";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { conflict, forbidden, invalid, notFound } from "@/lib/errors";
import { can, type AuthContext } from "@/lib/rbac/context";
import { canManageCourse, loadManagedCourse } from "@/server/course-access";
import { passingGrade, refreshCompletion } from "@/server/completion";
import { currentKey } from "@/server/enrollments";

function shuffle<T>(a: T[]) {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) { const j = randomInt(i + 1); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
}

// ============================================================ banco de questões

const optionList = (input: Record<string, unknown>) => {
  const out: { text: string; correct: boolean }[] = [];
  for (let i = 0; i < 8; i++) {
    const text = String(input[`opt${i}`] ?? "").trim();
    if (!text) continue;
    out.push({ text: text.slice(0, 1000), correct: input.correct === String(i) || input[`correct${i}`] === "on" });
  }
  return out;
};

const questionBase = z.object({
  type: z.enum(["SINGLE", "MULTIPLE", "TRUE_FALSE"]),
  statement: z.string().trim().min(5, "Escreva o enunciado.").max(5000),
  explanation: z.string().trim().max(3000).optional().transform((v) => v || null),
  difficulty: z.coerce.number().int().min(1).max(3).default(2),
  tags: z.string().trim().max(300).optional().transform((v) => (v ? v.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 10) : [])),
});

/** Converte o formulário em questão validada (alternativas opt0..opt7 e gabarito). */
export function parseQuestion(input: Record<string, unknown>) {
  const d = questionBase.parse(input);
  let options: { text: string; correct: boolean }[];
  if (d.type === "TRUE_FALSE") {
    const ans = input.tfAnswer;
    if (ans !== "true" && ans !== "false") throw invalid("Indique se a afirmação é verdadeira ou falsa.");
    options = [{ text: "Verdadeiro", correct: ans === "true" }, { text: "Falso", correct: ans === "false" }];
  } else {
    options = optionList(input);
    if (options.length < 2) throw invalid("Informe pelo menos 2 alternativas.");
    const right = options.filter((o) => o.correct).length;
    if (d.type === "SINGLE" && right !== 1) throw invalid("Marque exatamente uma alternativa correta.");
    if (d.type === "MULTIPLE" && right < 1) throw invalid("Marque pelo menos uma alternativa correta.");
  }
  return { ...d, options };
}

export async function createQuestion(ctx: AuthContext, courseId: string, input: Record<string, unknown>) {
  const course = await loadManagedCourse(ctx, courseId);
  const d = parseQuestion(input);
  const q = await db.question.create({
    data: {
      companyId: course.companyId, courseId, type: d.type, statement: d.statement, explanation: d.explanation, difficulty: d.difficulty, tags: d.tags, createdById: ctx.userId,
      options: { create: d.options.map((o, i) => ({ ...o, position: i + 1 })) },
    },
  });
  await audit({ action: "question.created", companyId: course.companyId, actorUserId: ctx.userId, entityType: "question", entityId: q.id });
  return q;
}

/** Cópia da questão guardada na tentativa. Contém o gabarito: nunca enviar inteira ao navegador. */
type SnapQuestion = { id: string; type: "SINGLE" | "MULTIPLE" | "TRUE_FALSE"; statement: string; explanation: string | null; points: number; options: { id: string; text: string; correct: boolean }[] };

/** Questões da tentativa como eram no início dela. Sem cópia (caso antigo), usa o banco atual. */
async function attemptQuestions(tx: Prisma.TransactionClient | typeof db, a: { examId: string; questionIds: string[]; snapshot: Prisma.JsonValue }): Promise<SnapQuestion[]> {
  if (a.snapshot) return a.snapshot as unknown as SnapQuestion[];
  const [questions, weights] = await Promise.all([
    tx.question.findMany({ where: { id: { in: a.questionIds } }, include: { options: { orderBy: { position: "asc" } } } }),
    tx.examQuestion.findMany({ where: { examId: a.examId, questionId: { in: a.questionIds } } }),
  ]);
  return a.questionIds.flatMap((qid) => {
    const q = questions.find((x) => x.id === qid);
    return q ? [snapQuestion(q, weights.find((w) => w.questionId === qid)?.points ?? 1)] : [];
  });
}

function snapQuestion(q: Omit<SnapQuestion, "points">, points: number): SnapQuestion {
  return { id: q.id, type: q.type, statement: q.statement, explanation: q.explanation, points, options: q.options.map((o) => ({ id: o.id, text: o.text, correct: o.correct })) };
}

/** Alternativas na ordem sorteada. Se a ordem guardada não corresponde mais às alternativas, usa a ordem original. */
function orderedOptions(q: SnapQuestion, order: string[] | undefined) {
  const found = (order ?? []).flatMap((id) => q.options.find((o) => o.id === id) ?? []);
  return found.length === q.options.length ? found : q.options;
}

/** Vale para as próximas tentativas: as já iniciadas usam a cópia guardada nelas. */
export async function updateQuestion(ctx: AuthContext, questionId: string, input: Record<string, unknown>) {
  const q = await db.question.findUnique({ where: { id: questionId } });
  if (!q) throw notFound();
  const course = await loadManagedCourse(ctx, q.courseId);
  const d = parseQuestion(input);
  await db.$transaction([
    db.questionOption.deleteMany({ where: { questionId } }),
    db.question.update({ where: { id: questionId }, data: { type: d.type, statement: d.statement, explanation: d.explanation, difficulty: d.difficulty, tags: d.tags, options: { create: d.options.map((o, i) => ({ ...o, position: i + 1 })) } } }),
  ]);
  await audit({ action: "question.updated", companyId: course.companyId, actorUserId: ctx.userId, entityType: "question", entityId: questionId, ip: ctx.ip, userAgent: ctx.userAgent });
}

export async function setQuestionActive(ctx: AuthContext, questionId: string, active: boolean) {
  const q = await db.question.findUnique({ where: { id: questionId } });
  if (!q) throw notFound();
  await loadManagedCourse(ctx, q.courseId);
  await db.question.update({ where: { id: questionId }, data: { active } });
}

export async function listQuestions(ctx: AuthContext, courseId: string) {
  await loadManagedCourse(ctx, courseId);
  return db.question.findMany({ where: { courseId }, orderBy: { createdAt: "desc" }, include: { options: { orderBy: { position: "asc" } }, _count: { select: { examQuestions: true } } } });
}

export async function getQuestion(ctx: AuthContext, id: string) {
  const q = await db.question.findUnique({ where: { id }, include: { options: { orderBy: { position: "asc" } } } });
  if (!q) throw notFound();
  await loadManagedCourse(ctx, q.courseId);
  return q;
}

// ============================================================ provas

const intOpt = (min: number, max: number) => z.string().trim().optional().transform((v) => (v ? Number(v) : null)).refine((v) => v === null || (Number.isInteger(v) && v >= min && v <= max), `Use um número de ${min} a ${max}.`);

export const examSchema = z.object({
  title: z.string().trim().min(3, "Informe o título.").max(160),
  instructions: z.string().trim().max(5000).optional().transform((v) => v || null),
  kind: z.enum(["QUIZ", "FINAL"]),
  timeLimitMinutes: intOpt(1, 600),
  maxAttempts: z.coerce.number().int().min(1, "Mínimo 1 tentativa.").max(20),
  passingGrade: intOpt(0, 100),
  drawCount: intOpt(1, 500),
  minProgressPercent: z.coerce.number().int().min(0).max(100).default(0),
  shuffle: z.string().optional().transform((v) => v === "on"),
  showAnswers: z.string().optional().transform((v) => v === "on"),
});

export async function createExam(ctx: AuthContext, courseId: string, input: unknown) {
  const course = await loadManagedCourse(ctx, courseId);
  const d = examSchema.parse(input);
  const max = await db.exam.aggregate({ where: { courseId }, _max: { position: true } });
  const e = await db.exam.create({ data: { ...d, courseId, position: (max._max.position ?? 0) + 1 } });
  await audit({ action: "exam.created", companyId: course.companyId, actorUserId: ctx.userId, entityType: "exam", entityId: e.id, metadata: { title: e.title } });
  return e;
}

async function loadManagedExam(ctx: AuthContext, examId: string) {
  const exam = await db.exam.findUnique({ where: { id: examId } });
  if (!exam) throw notFound("Prova não encontrada.");
  const course = await loadManagedCourse(ctx, exam.courseId);
  return { exam, course };
}

export async function updateExam(ctx: AuthContext, examId: string, input: unknown) {
  const { exam } = await loadManagedExam(ctx, examId);
  const d = examSchema.parse(input);
  if (exam.status === "PUBLISHED") await assertPublishable(examId, d.drawCount);
  await db.exam.update({ where: { id: examId }, data: d });
}

export async function setExamQuestions(ctx: AuthContext, examId: string, items: { questionId: string; points: number }[]) {
  const { exam } = await loadManagedExam(ctx, examId);
  const ids = [...new Set(items.map((i) => i.questionId))];
  const valid = await db.question.count({ where: { id: { in: ids }, courseId: exam.courseId } });
  if (valid !== ids.length) throw invalid("Questão inválida para este curso.");
  if (items.some((i) => !Number.isInteger(i.points) || i.points < 1 || i.points > 100)) throw invalid("Pontos por questão: 1 a 100.");
  if (exam.status === "PUBLISHED" && ids.length === 0) throw invalid("Uma prova publicada precisa de questões.");
  await db.$transaction([
    db.examQuestion.deleteMany({ where: { examId } }),
    db.examQuestion.createMany({ data: items.filter((i, n) => items.findIndex((x) => x.questionId === i.questionId) === n).map((i, n) => ({ examId, questionId: i.questionId, points: i.points, position: n + 1 })) }),
  ]);
}

async function assertPublishable(examId: string, drawCount: number | null) {
  const count = await db.examQuestion.count({ where: { examId, question: { active: true } } });
  if (count === 0) throw invalid("Adicione questões à prova antes de publicar.");
  if (drawCount && drawCount > count) throw invalid(`O sorteio pede ${drawCount} questões, mas a prova tem ${count} ativas.`);
}

export async function setExamStatus(ctx: AuthContext, examId: string, status: "DRAFT" | "PUBLISHED" | "ARCHIVED") {
  const { exam, course } = await loadManagedExam(ctx, examId);
  if (status === "PUBLISHED") await assertPublishable(examId, exam.drawCount);
  if (status === "DRAFT" && (await db.examAttempt.count({ where: { examId } }))) throw invalid("Esta prova já tem tentativas: arquive em vez de voltar para rascunho.");
  await db.exam.update({ where: { id: examId }, data: { status } });
  await audit({ action: `exam.${status.toLowerCase()}`, companyId: course.companyId, actorUserId: ctx.userId, entityType: "exam", entityId: examId });
}

export async function deleteExam(ctx: AuthContext, examId: string) {
  await loadManagedExam(ctx, examId);
  if (await db.examAttempt.count({ where: { examId } })) throw invalid("Esta prova já tem tentativas: arquive em vez de excluir.");
  await db.exam.delete({ where: { id: examId } });
}

export async function listExams(ctx: AuthContext, courseId: string) {
  await loadManagedCourse(ctx, courseId);
  return db.exam.findMany({ where: { courseId }, orderBy: { position: "asc" }, include: { _count: { select: { questions: true, attempts: true } } } });
}

export async function getExamForEdit(ctx: AuthContext, examId: string) {
  const { exam, course } = await loadManagedExam(ctx, examId);
  const [questions, bank, stats] = await Promise.all([
    db.examQuestion.findMany({ where: { examId }, orderBy: { position: "asc" } }),
    db.question.findMany({ where: { courseId: exam.courseId }, orderBy: { createdAt: "asc" }, select: { id: true, statement: true, type: true, difficulty: true, active: true, tags: true } }),
    db.examAttempt.aggregate({ where: { examId, status: { not: "IN_PROGRESS" } }, _avg: { score: true }, _count: true }),
  ]);
  const passed = await db.examAttempt.count({ where: { examId, passed: true } });
  return { exam, course, questions, bank, stats: { attempts: stats._count, avg: stats._avg.score === null ? null : Math.round(stats._avg.score), passed }, passing: passingGrade(exam, course) };
}

// ============================================================ tentativas do aluno

async function activeEnrollment(ctx: AuthContext, courseId: string) {
  const e = await db.enrollment.findUnique({ where: currentKey(ctx.userId, courseId) });
  if (!e || e.companyId !== ctx.companyId || !["ACTIVE", "COMPLETED"].includes(e.status) || (e.expiresAt && e.expiresAt <= new Date())) throw forbidden("Matrícula inválida ou expirada.");
  return e;
}

/** Provas do curso para o aluno, com tentativas e disponibilidade. */
export async function studentExams(ctx: AuthContext, courseId: string) {
  const e = await db.enrollment.findUnique({ where: currentKey(ctx.userId, courseId) });
  const course = await db.course.findUniqueOrThrow({ where: { id: courseId }, select: { minGrade: true } });
  const exams = await db.exam.findMany({ where: { courseId, status: "PUBLISHED" }, orderBy: { position: "asc" }, include: { _count: { select: { questions: true } } } });
  const attempts = e ? await db.examAttempt.findMany({ where: { enrollmentId: e.id }, orderBy: { number: "asc" } }) : [];
  return exams.map((x) => {
    const mine = attempts.filter((a) => a.examId === x.id);
    const finished = mine.filter((a) => a.status !== "IN_PROGRESS");
    const open = mine.find((a) => a.status === "IN_PROGRESS" && (!a.deadline || a.deadline > new Date()));
    const best = finished.reduce<number | null>((m, a) => (a.score !== null && (m === null || a.score > m) ? a.score : m), null);
    const passed = finished.some((a) => a.passed);
    const progressOk = !!e && e.progressPercent >= x.minProgressPercent;
    const remaining = x.maxAttempts - finished.length;
    let blocked: string | null = null;
    if (!e) blocked = "Matricule-se para fazer a prova.";
    else if (!progressOk) blocked = `Libera com ${x.minProgressPercent}% do conteúdo concluído.`;
    else if (passed && x.kind === "FINAL") blocked = null;
    else if (!open && finished.length >= x.maxAttempts) blocked = "Tentativas esgotadas.";
    return {
      id: x.id, title: x.title, kind: x.kind, timeLimitMinutes: x.timeLimitMinutes, maxAttempts: x.maxAttempts,
      questionCount: x.drawCount ?? x._count.questions, passing: passingGrade(x, course), attemptsUsed: finished.length, remaining: Math.max(0, remaining),
      best, passed, open: open?.id ?? null, blocked, canStart: !blocked && !(passed && x.kind === "FINAL") && (open ? true : finished.length < x.maxAttempts),
      lastAttemptId: finished.at(-1)?.id ?? null,
    };
  });
}

export async function startAttempt(ctx: AuthContext, examId: string) {
  const exam = await db.exam.findUnique({ where: { id: examId }, include: { questions: { where: { question: { active: true } }, orderBy: { position: "asc" }, include: { question: { include: { options: { orderBy: { position: "asc" } } } } } } } });
  if (!exam || exam.status !== "PUBLISHED") throw notFound("Prova não encontrada.");
  const e = await activeEnrollment(ctx, exam.courseId);
  if (e.progressPercent < exam.minProgressPercent) throw forbidden(`A prova libera com ${exam.minProgressPercent}% do conteúdo concluído.`);
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Enrollment" WHERE id = ${e.id} FOR UPDATE`;
    const prev = await tx.examAttempt.findMany({ where: { examId, enrollmentId: e.id }, orderBy: { number: "asc" } });
    const open = prev.find((a) => a.status === "IN_PROGRESS");
    if (open) {
      if (!open.deadline || open.deadline > new Date()) return open;
      await gradeAttempt(tx, open.id, "EXPIRED");
    }
    const done = await tx.examAttempt.count({ where: { examId, enrollmentId: e.id, status: { not: "IN_PROGRESS" } } });
    if (exam.kind === "FINAL" && (await tx.examAttempt.count({ where: { examId, enrollmentId: e.id, passed: true } }))) throw conflict("Você já foi aprovado nesta prova.");
    if (done >= exam.maxAttempts) throw invalid("Você usou todas as tentativas desta prova.");
    let qs = exam.questions;
    if (exam.shuffle) qs = shuffle(qs);
    if (exam.drawCount) qs = (exam.shuffle ? qs : shuffle(qs)).slice(0, exam.drawCount);
    if (!qs.length) throw invalid("Esta prova não tem questões disponíveis.");
    const optionOrder = Object.fromEntries(qs.map((q) => {
      const ids = q.question.options.map((o) => o.id);
      return [q.questionId, exam.shuffle && q.question.type !== "TRUE_FALSE" ? shuffle(ids) : ids];
    }));
    const a = await tx.examAttempt.create({
      data: {
        examId, enrollmentId: e.id, userId: ctx.userId, number: prev.length + 1, questionIds: qs.map((q) => q.questionId), optionOrder,
        snapshot: qs.map((q) => snapQuestion(q.question, q.points)),
        deadline: exam.timeLimitMinutes ? new Date(Date.now() + exam.timeLimitMinutes * 60_000) : null,
      },
    });
    await audit({ action: "exam.attempt_started", companyId: e.companyId, actorUserId: ctx.userId, entityType: "exam_attempt", entityId: a.id }, tx);
    return a;
  });
}

const GRACE_MS = 30_000; // tolerância de rede após o fim do tempo

async function loadOwnAttempt(ctx: AuthContext, attemptId: string) {
  const a = await db.examAttempt.findUnique({ where: { id: attemptId }, include: { exam: true } });
  if (!a || a.userId !== ctx.userId) throw notFound("Tentativa não encontrada.");
  return a;
}

/** Tentativa em andamento para o aluno responder (sem o gabarito). */
export async function getAttempt(ctx: AuthContext, attemptId: string) {
  let a = await loadOwnAttempt(ctx, attemptId);
  if (a.status === "IN_PROGRESS" && a.deadline && a.deadline.getTime() + GRACE_MS < Date.now()) {
    await db.$transaction((tx) => gradeAttempt(tx, a.id, "EXPIRED"));
    await refreshCompletion(a.enrollmentId);
    a = await loadOwnAttempt(ctx, attemptId);
  }
  const questions = await attemptQuestions(db, a);
  const answers = await db.attemptAnswer.findMany({ where: { attemptId } });
  const order = a.optionOrder as Record<string, string[]>;
  const finished = a.status !== "IN_PROGRESS";
  const reveal = finished && a.exam.showAnswers;
  const course = await db.course.findUniqueOrThrow({ where: { id: a.exam.courseId }, select: { id: true, title: true, minGrade: true } });
  return {
    attempt: { id: a.id, number: a.number, status: a.status, deadline: a.deadline, startedAt: a.startedAt, submittedAt: a.submittedAt, score: a.score, passed: a.passed },
    exam: { id: a.exam.id, title: a.exam.title, instructions: a.exam.instructions, kind: a.exam.kind, passing: passingGrade(a.exam, course), showAnswers: a.exam.showAnswers },
    course: { id: course.id, title: course.title },
    questions: questions.map((q) => {
      const qid = q.id;
      const ans = answers.find((x) => x.questionId === qid);
      return {
        id: q.id, type: q.type, statement: q.statement,
        explanation: reveal ? q.explanation : null,
        correct: finished ? ans?.correct ?? false : null,
        selected: ans?.selectedOptionIds ?? [],
        options: orderedOptions(q, order[qid]).map((o) => ({ id: o.id, text: o.text, ...(reveal ? { isCorrect: o.correct } : {}) })),
      };
    }),
  };
}

/** Salvamento automático de uma resposta (durante o tempo da prova). */
export async function saveAnswer(ctx: AuthContext, attemptId: string, input: unknown) {
  const d = z.object({ questionId: z.string().min(1), optionIds: z.array(z.string().min(1)).max(10) }).parse(input);
  const a = await loadOwnAttempt(ctx, attemptId);
  if (a.status !== "IN_PROGRESS") throw invalid("Esta tentativa já foi encerrada.");
  if (a.deadline && a.deadline.getTime() + GRACE_MS < Date.now()) throw invalid("O tempo da prova terminou.");
  if (!a.questionIds.includes(d.questionId)) throw invalid("Questão não pertence a esta prova.");
  const valid = (await attemptQuestions(db, a)).find((q) => q.id === d.questionId)?.options.map((o) => o.id) ?? [];
  if (d.optionIds.some((o) => !valid.includes(o))) throw invalid("Alternativa inválida.");
  await db.attemptAnswer.upsert({
    where: { attemptId_questionId: { attemptId, questionId: d.questionId } },
    create: { attemptId, questionId: d.questionId, selectedOptionIds: [...new Set(d.optionIds)] },
    update: { selectedOptionIds: [...new Set(d.optionIds)] },
  });
}

export async function submitAttempt(ctx: AuthContext, attemptId: string) {
  const a = await loadOwnAttempt(ctx, attemptId);
  if (a.status !== "IN_PROGRESS") return a;
  const late = !!a.deadline && a.deadline.getTime() + GRACE_MS < Date.now();
  const r = await db.$transaction((tx) => gradeAttempt(tx, attemptId, late ? "EXPIRED" : "SUBMITTED"));
  await refreshCompletion(a.enrollmentId);
  return r;
}

/** Correção no servidor. Múltipla escolha exige o conjunto exato de alternativas corretas. */
async function gradeAttempt(tx: Prisma.TransactionClient, attemptId: string, status: "SUBMITTED" | "EXPIRED") {
  const locked = await tx.$queryRaw<{ status: string }[]>`SELECT status FROM "ExamAttempt" WHERE id = ${attemptId} FOR UPDATE`;
  if (locked[0]?.status !== "IN_PROGRESS") return tx.examAttempt.findUniqueOrThrow({ where: { id: attemptId } });
  const a = await tx.examAttempt.findUniqueOrThrow({ where: { id: attemptId }, include: { exam: { include: { course: { select: { minGrade: true } } } } } });
  const questions = await attemptQuestions(tx, a);
  const answers = await tx.attemptAnswer.findMany({ where: { attemptId } });
  let total = 0, got = 0;
  for (const qid of a.questionIds) {
    const q = questions.find((x) => x.id === qid);
    const pts = q?.points ?? 1;
    total += pts;
    if (!q) continue;
    const right = new Set(q.options.filter((o) => o.correct).map((o) => o.id));
    const ans = answers.find((x) => x.questionId === qid);
    const sel = new Set(ans?.selectedOptionIds ?? []);
    const ok = sel.size === right.size && [...sel].every((s) => right.has(s));
    if (ok) got += pts;
    if (ans) await tx.attemptAnswer.update({ where: { id: ans.id }, data: { correct: ok, points: ok ? pts : 0 } });
    else await tx.attemptAnswer.create({ data: { attemptId, questionId: qid, selectedOptionIds: [], correct: false, points: 0 } });
  }
  const score = total ? Math.round((got / total) * 100) : 0;
  const passed = score >= passingGrade(a.exam, a.exam.course);
  const r = await tx.examAttempt.update({ where: { id: attemptId }, data: { status, submittedAt: new Date(), score, passed } });
  await audit({ action: "exam.attempt_submitted", actorUserId: a.userId, entityType: "exam_attempt", entityId: attemptId, metadata: { score, passed, status } }, tx);
  return r;
}

/** Histórico de avaliações do próprio aluno. */
export async function myAssessments(ctx: AuthContext) {
  const [attempts, practicals] = await Promise.all([
    db.examAttempt.findMany({ where: { userId: ctx.userId, status: { not: "IN_PROGRESS" } }, orderBy: { submittedAt: "desc" }, include: { exam: { select: { title: true, kind: true, course: { select: { id: true, title: true } } } } } }),
    db.practicalAssessment.findMany({ where: { enrollment: { userId: ctx.userId } }, orderBy: { assessedAt: "desc" }, include: { evaluator: { select: { name: true } }, enrollment: { select: { course: { select: { title: true } } } } } }),
  ]);
  return { attempts, practicals };
}

// ============================================================ avaliação prática

export function canRecordPractical(ctx: AuthContext, course: { companyId: string; ownerId: string; instructors?: { userId: string }[] }) {
  if (course.companyId !== ctx.companyId || !can(ctx, "practical.record")) return false;
  return can(ctx, "students.read_all") || canManageCourse(ctx, course) || course.ownerId === ctx.userId || !!course.instructors?.some((i) => i.userId === ctx.userId);
}

function assertAssessable(e: { status: string; archiveKey: string }) {
  if (e.status === "CANCELLED") throw invalid("Matrícula cancelada.");
  if (e.archiveKey) throw invalid("Esta é uma edição anterior do curso. Registre na matrícula atual.");
}

/** Frequência total do aluno no curso, apurada pelo instrutor. O registro mais recente é o que vale. */
export async function recordAttendance(ctx: AuthContext, enrollmentId: string, input: unknown) {
  const d = z.object({
    percent: z.string().trim().min(1, "Informe a frequência.").transform(Number).refine((v) => Number.isInteger(v) && v >= 0 && v <= 100, "Frequência de 0 a 100."),
    location: z.string().trim().max(200).optional().transform((v) => v || null),
    notes: z.string().trim().max(3000).optional().transform((v) => v || null),
  }).parse(input);
  const e = await db.enrollment.findUnique({ where: { id: enrollmentId }, include: { course: { include: { instructors: true } } } });
  if (!e || e.companyId !== ctx.companyId) throw notFound();
  if (!canRecordPractical(ctx, e.course)) throw forbidden("Você não pode registrar frequência neste curso.");
  assertAssessable(e);
  const r = await db.attendanceRecord.create({ data: { enrollmentId, recordedById: ctx.userId, ...d } });
  await audit({ action: "attendance.recorded", companyId: e.companyId, actorUserId: ctx.userId, entityType: "enrollment", entityId: enrollmentId, metadata: { percent: d.percent }, ip: ctx.ip, userAgent: ctx.userAgent });
  await refreshCompletion(enrollmentId);
  return r;
}

export async function recordPractical(ctx: AuthContext, enrollmentId: string, input: unknown) {
  const d = z.object({
    result: z.enum(["PASSED", "FAILED"]),
    score: z.string().trim().optional().transform((v) => (v ? Number(v) : null)).refine((v) => v === null || (Number.isInteger(v) && v >= 0 && v <= 100), "Nota de 0 a 100."),
    notes: z.string().trim().max(3000).optional().transform((v) => v || null),
    location: z.string().trim().max(200).optional().transform((v) => v || null),
  }).parse(input);
  const e = await db.enrollment.findUnique({ where: { id: enrollmentId }, include: { course: { include: { instructors: true } } } });
  if (!e || e.companyId !== ctx.companyId) throw notFound();
  if (!canRecordPractical(ctx, e.course)) throw forbidden("Você não pode avaliar alunos deste curso.");
  assertAssessable(e);
  const p = await db.practicalAssessment.create({ data: { enrollmentId, evaluatorId: ctx.userId, ...d } });
  await audit({ action: "practical.recorded", companyId: e.companyId, actorUserId: ctx.userId, entityType: "enrollment", entityId: enrollmentId, metadata: { result: d.result, score: d.score } });
  await refreshCompletion(enrollmentId);
  return p;
}
