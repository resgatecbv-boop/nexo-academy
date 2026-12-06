import { db } from "@/lib/db";
import { forbidden, notFound } from "@/lib/errors";
import { can, type AuthContext } from "@/lib/rbac/context";

/** Pode gerenciar este curso? Todos da empresa (manage_all) ou só os próprios (manage_own). */
export function canManageCourse(ctx: AuthContext, course: { companyId: string; ownerId: string; instructors?: { userId: string }[] }) {
  if (course.companyId !== ctx.companyId) return false;
  if (can(ctx, "courses.manage_all")) return true;
  if (!can(ctx, "courses.manage_own")) return false;
  return course.ownerId === ctx.userId || !!course.instructors?.some((i) => i.userId === ctx.userId);
}

/** Pode acompanhar os alunos deste curso? */
export function canViewCourseStudents(ctx: AuthContext, course: { companyId: string; ownerId: string; instructors?: { userId: string }[] }) {
  if (course.companyId !== ctx.companyId) return false;
  if (can(ctx, "students.read_all") || can(ctx, "enrollments.manage")) return true;
  return can(ctx, "students.read_own") && (course.ownerId === ctx.userId || !!course.instructors?.some((i) => i.userId === ctx.userId));
}

/** Carrega um curso que o usuário pode gerenciar. Curso de outra empresa = não encontrado. */
export async function loadManagedCourse(ctx: AuthContext, courseId: string) {
  const course = await db.course.findUnique({ where: { id: courseId }, include: { instructors: true } });
  if (!course || course.companyId !== ctx.companyId) throw notFound("Curso não encontrado.");
  if (!canManageCourse(ctx, course)) throw forbidden("Você só pode gerenciar os cursos sob sua responsabilidade.");
  return course;
}

export async function loadManagedLesson(ctx: AuthContext, lessonId: string) {
  const lesson = await db.lesson.findUnique({ where: { id: lessonId }, select: { id: true, courseId: true, moduleId: true } });
  if (!lesson) throw notFound("Aula não encontrada.");
  const course = await loadManagedCourse(ctx, lesson.courseId);
  return { lesson, course };
}
