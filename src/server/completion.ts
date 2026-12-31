import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { issueCertificate } from "@/server/certificates";

export const DEFAULT_PASSING_GRADE = 70;

export function passingGrade(exam: { passingGrade: number | null }, course: { minGrade: number | null }) {
  return exam.passingGrade ?? course.minGrade ?? DEFAULT_PASSING_GRADE;
}

const IN_PERSON = ["PRESENCIAL", "HIBRIDO"];

/** Presencial e híbrido sempre exigem frequência registrada; os demais, quando o curso define um mínimo. Sem mínimo definido, vale 100%. */
export function attendanceRule(course: { modality: string; minAttendance: number | null }) {
  return { required: IN_PERSON.includes(course.modality) || !!course.minAttendance, min: course.minAttendance ?? 100 };
}

/** Situação de cada requisito de conclusão de uma matrícula. */
export async function completionStatus(enrollmentId: string) {
  const e = await db.enrollment.findUniqueOrThrow({
    where: { id: enrollmentId },
    include: {
      course: { select: { id: true, minGrade: true, modality: true, minAttendance: true, requiresPractical: true, certificateEnabled: true } },
      attempts: { where: { status: { in: ["SUBMITTED", "EXPIRED"] } }, select: { examId: true, score: true, passed: true } },
      practicals: { orderBy: { assessedAt: "desc" }, take: 1 },
      attendances: { orderBy: { recordedAt: "desc" }, take: 1 },
    },
  });
  const finals = await db.exam.findMany({ where: { courseId: e.courseId, kind: "FINAL", status: "PUBLISHED" }, orderBy: { position: "asc" }, select: { id: true, title: true, passingGrade: true } });
  const exams = finals.map((x) => {
    const mine = e.attempts.filter((a) => a.examId === x.id);
    const best = mine.reduce<number | null>((m, a) => (a.score !== null && (m === null || a.score > m) ? a.score : m), null);
    return { examId: x.id, title: x.title, best, passing: passingGrade(x, e.course), passed: mine.some((a) => a.passed) };
  });
  const lastPractical = e.practicals[0] ?? null;
  const practical = { required: e.course.requiresPractical, passed: lastPractical?.result === "PASSED", last: lastPractical };
  const rule = attendanceRule(e.course);
  const percent = e.attendances[0]?.percent ?? null;
  const attendance = { ...rule, percent, passed: percent !== null && percent >= rule.min };
  const contentDone = e.progressPercent >= 100;
  const examsDone = exams.every((x) => x.passed);
  const complete = contentDone && examsDone && (!practical.required || practical.passed) && (!attendance.required || attendance.passed);
  const grades = exams.map((x) => x.best).filter((v): v is number => v !== null);
  const grade = grades.length ? Math.round(grades.reduce((s, v) => s + v, 0) / grades.length) : (practical.last?.score ?? null);
  return { enrollment: e, contentDone, exams, examsDone, practical, attendance, complete, grade };
}

/**
 * Reavalia a conclusão. Marca a matrícula como concluída quando todos os
 * requisitos estão cumpridos e emite o certificado se o curso emitir.
 */
export async function refreshCompletion(enrollmentId: string) {
  const st = await completionStatus(enrollmentId);
  const e = st.enrollment;
  if (st.complete && e.status === "ACTIVE") {
    await db.enrollment.update({ where: { id: e.id }, data: { status: "COMPLETED", completedAt: new Date() } });
    await audit({ action: "enrollment.completed", companyId: e.companyId, actorUserId: e.userId, entityType: "enrollment", entityId: e.id });
  }
  if (st.complete && e.course.certificateEnabled && e.status !== "CANCELLED") {
    await issueCertificate(e.id, st.grade);
  }
  return st;
}
