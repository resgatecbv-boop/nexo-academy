import { academyCover, academyBanner, academyLogo } from "@/lib/academy-art";
import Link from "next/link";
import { requireAuth } from "@/lib/auth/current";
import { AppError } from "@/lib/errors";
import { canRestartWithSubscription, getStudentCourse } from "@/server/learning";
import { coursePrice } from "@/lib/price";
import { RestartButton } from "./restart";
import { LEVELS, MODALITIES } from "@/server/courses";
import { formatDate, formatDateTime } from "@/lib/format";
import { Alert, Badge, ButtonLink, Card, EmptyState } from "@/components/ui";
import { ProgressBar, studyTime } from "@/components/progress";
import { studentExams } from "@/server/assessments";
import { completionStatus } from "@/server/completion";
import { db } from "@/lib/db";
import { imageUrl } from "@/server/sales-images";
import { ExamList } from "./exams";

export const metadata = { title: "Curso" };

export default async function StudentCoursePage({ params }: { params: Promise<{ courseId: string }> }) {
  const ctx = await requireAuth();
  const { courseId } = await params;
  let view: Awaited<ReturnType<typeof getStudentCourse>>;
  try {
    view = await getStudentCourse(ctx, courseId);
  } catch (e) {
    if (e instanceof AppError) return <EmptyState title="Curso indisponível">{e.message} <Link href="/aprender" className="text-brand hover:underline">Voltar para meus cursos</Link></EmptyState>;
    throw e;
  }
  const { course, modules, enrollment, preview, nextLessonId } = view;
  const [exams, status, cert] = await Promise.all([
    studentExams(ctx, course.id),
    enrollment && !preview ? completionStatus(enrollment.id) : Promise.resolve(null),
    enrollment ? db.certificate.findUnique({ where: { enrollmentId: enrollment.id }, select: { code: true, status: true } }) : Promise.resolve(null),
  ]);
  const canRestart = !!enrollment && (canRestartWithSubscription(enrollment) || (coursePrice(course) === 0 && enrollment.status === "COMPLETED")) && course.status === "PUBLISHED";
  const total = modules.reduce((s, m) => s + m.lessons.length, 0);
  const done = modules.reduce((s, m) => s + m.lessons.filter((l) => l.completed).length, 0);
  const cover = imageUrl("curso", course.id, course.coverKey, course.coverVersion) ?? academyCover(course.title);
  return (
    <>
      {preview && <div className="mb-4"><Alert>Pré-visualização de gestor: todas as aulas aparecem liberadas e nenhum progresso é registrado.</Alert></div>}
      <section className="relative isolate mb-6 overflow-hidden rounded-2xl bg-gradient-to-br from-zinc-950 via-zinc-900 to-orange-950 p-6 text-white sm:p-10">{cover && <img src={cover} alt="" className="absolute inset-0 -z-20 size-full object-cover opacity-40"/>}<div className="absolute inset-0 -z-10 bg-gradient-to-r from-black/90 to-black/30"/><p className="text-xs font-bold uppercase tracking-widest text-orange-300">Nexo Academy · Formação profissional</p><h1 className="mt-3 max-w-3xl text-3xl font-black sm:text-4xl">{course.title}</h1>{course.subtitle && <p className="mt-3 max-w-xl text-zinc-200">{course.subtitle}</p>}<p className="mt-4 text-sm text-zinc-300">{modules.length} módulos · {total} aulas</p>{nextLessonId && <div className="mt-5"><ButtonLink href={`/aprender/${course.id}/aula/${nextLessonId}`}>{done === 0 ? "Começar" : done === total ? "Revisar" : "Continuar"}</ButtonLink></div>}</section>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          {modules.length === 0 || total === 0 ? <EmptyState title="Ainda sem aulas">O conteúdo deste curso está em preparação.</EmptyState> : modules.map((m) => (
            <Card key={m.id} className="p-0">
              <div className="border-b border-line px-4 py-3">
                <h2 className="font-semibold">Módulo {m.position}: {m.title}</h2>
                <p className="text-xs text-muted">{m.lessons.filter((l) => l.completed).length} de {m.lessons.length} aula(s) concluída(s)</p>
              </div>
              <ol className="divide-y divide-line">
                {m.lessons.map((l) => {
                  const icon = l.completed ? "✓" : !l.availability.available ? "🔒" : l.started ? "◐" : "○";
                  const body = (
                    <div className="flex items-center gap-3 px-4 py-3">
                      <span aria-hidden className={`grid size-7 shrink-0 place-items-center rounded-full text-sm ${l.completed ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300" : "bg-surface-2 text-muted"}`}>{icon}</span>
                      <div className="min-w-0 flex-1">
                        <div className="font-medium">{m.position}.{l.position} {l.title}</div>
                        <div className="text-xs text-muted">
                          {l.completed ? "Concluída" : l.availability.available ? (l.started ? "Em andamento" : "Não iniciada") : `${l.availability.reason}${"releaseAt" in l.availability && l.availability.releaseAt ? ` (${formatDateTime(l.availability.releaseAt)})` : ""}`}
                          {l.durationMinutes ? ` · ${l.durationMinutes} min` : ""}
                        </div>
                      </div>
                    </div>
                  );
                  return <li key={l.id}>{l.availability.available ? <Link href={`/aprender/${course.id}/aula/${l.id}`} className="block hover:bg-surface-2/60">{body}</Link> : <div className="opacity-70" aria-disabled>{body}</div>}</li>;
                })}
              </ol>
            </Card>
          ))}
        </div>
        <div className="space-y-4">
          <Card>
            <h2 className="mb-3 font-semibold">Seu progresso</h2>
            <ProgressBar value={enrollment && !preview ? enrollment.progressPercent : 0} />
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between gap-2"><dt className="text-muted">Aulas concluídas</dt><dd>{done} de {total}</dd></div>
              {enrollment && !preview && <div className="flex justify-between gap-2"><dt className="text-muted">Tempo de estudo</dt><dd>{studyTime(enrollment.secondsStudied)}</dd></div>}
              {enrollment?.expiresAt && <div className="flex justify-between gap-2"><dt className="text-muted">Acesso até</dt><dd>{formatDate(enrollment.expiresAt)}</dd></div>}
            </dl>
            {status && (
              <ul className="mt-4 space-y-1 border-t border-line pt-3 text-sm">
                <li>{status.contentDone ? "✓" : "○"} Conteúdo concluído</li>
                {status.exams.map((x) => <li key={x.examId}>{x.passed ? "✓" : "○"} {x.title} (mínimo {x.passing}%)</li>)}
                {status.attendance.required && <li>{status.attendance.passed ? "✓" : "○"} Frequência mínima de {status.attendance.min}% {status.attendance.percent === null ? "(ainda não registrada)" : `(registrada: ${status.attendance.percent}%)`}</li>}
                {status.practical.required && <li>{status.practical.passed ? "✓" : "○"} Avaliação prática {status.practical.last && !status.practical.passed ? "(não apto na última avaliação)" : ""}</li>}
              </ul>
            )}
            {enrollment?.status === "COMPLETED" && <p className="mt-3 text-sm font-medium text-emerald-700 dark:text-emerald-400">Curso concluído.</p>}
            {cert && cert.status === "VALID" && <ButtonLink href={`/api/certificados/${cert.code}/pdf`} variant="secondary" className="mt-3 w-full">Baixar certificado</ButtonLink>}
            {enrollment?.status === "COMPLETED" && !preview && (canRestart ? <div className="mt-3"><RestartButton courseId={course.id} /></div> : course.status === "PUBLISHED" && <p className="mt-3 text-sm"><Link href={`/cursos/${course.slug}`} className="text-brand hover:underline">Quero refazer este curso</Link></p>)}
          </Card>
          <Card>
            <h2 className="mb-1 font-semibold">Tutor de IA</h2>
            <p className="mb-3 text-sm text-muted">Tire dúvidas, peça resumos, exemplos e revisões com base no material deste curso.</p>
            <ButtonLink href={`/aprender/${courseId}/tutor`} variant="secondary" className="w-full">Abrir o tutor</ButtonLink>
          </Card>
          {exams.length > 0 && <Card><h2 className="mb-3 font-semibold">Avaliações</h2><ExamList exams={exams} preview={preview} /></Card>}
          <Card>
            <h2 className="mb-3 font-semibold">Sobre o curso</h2>
            <div className="mb-3 flex flex-wrap gap-1.5"><Badge tone="brand">{MODALITIES[course.modality]}</Badge><Badge>{LEVELS[course.level]}</Badge></div>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between gap-2"><dt className="text-muted">Responsável</dt><dd className="text-right">{course.owner.name}</dd></div>
              {course.workloadMinutes > 0 && <div className="flex justify-between gap-2"><dt className="text-muted">Carga horária</dt><dd>{Math.round(course.workloadMinutes / 60)} h</dd></div>}
            </dl>
            {course.description && <p className="mt-3 whitespace-pre-line text-sm">{course.description}</p>}
            {course.objectives && <><h3 className="mt-3 text-sm font-semibold">Objetivos</h3><p className="whitespace-pre-line text-sm">{course.objectives}</p></>}
          </Card>
        </div>
      </div>
    </>
  );
}
