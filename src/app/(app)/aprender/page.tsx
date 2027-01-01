/* eslint-disable @next/next/no-img-element */
import { academyCover } from "@/lib/academy-art";
import { TrainingArt } from "@/components/training-art";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/rbac/context";
import { myLearning } from "@/server/learning";
import { MODALITIES } from "@/server/courses";
import { formatDate } from "@/lib/format";
import { Badge, ButtonLink, EmptyState } from "@/components/ui";
import { imageUrl } from "@/server/sales-images";
import { ProgressBar, studyTime } from "@/components/progress";

export const metadata = { title: "Meus cursos" };

const cover = (c: { id: string; title: string; coverKey: string | null; coverVersion: number }) => imageUrl("curso", c.id, c.coverKey, c.coverVersion) ?? academyCover(c.title);

export default async function MyCoursesPage() {
  const ctx = await requireAuth();
  if (!can(ctx, "learning.self")) redirect("/sem-permissao");
  const d = await myLearning(ctx);
  const next = d.list.find((e) => e.courseId === d.continueAt?.courseId);
  const nextCover = next && cover(next.course);
  return (
    <>
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold sm:text-4xl">Meus cursos</h1>
          <p className="mt-2 text-muted">{d.inProgress.length} em andamento, {d.completed.length} concluído(s), {d.certificates} certificado(s). Tempo de estudo: {studyTime(d.secondsStudied)}.</p>
        </div>
        <ButtonLink href="/aprender/catalogo" variant="secondary">Explorar catálogo</ButtonLink>
      </div>
      {next && d.continueAt && (
        <section aria-label="Continuar estudando" className="cut cut-lg relative isolate mb-12 overflow-hidden bg-surface">
          {nextCover && <img src={nextCover} alt="" className="absolute right-10 top-0 -z-10 hidden h-full w-auto object-contain md:block" />}
          <div className="flex max-w-xl flex-col items-start gap-4 p-6 sm:p-10">
            <p className="text-muted">{d.continueAt.courseTitle}</p>
            <h2 className="text-2xl font-extrabold leading-tight sm:text-3xl">{d.continueAt.lessonTitle}</h2>
            <div className="w-full max-w-md"><ProgressBar value={next.progressPercent} label={`Progresso em ${d.continueAt.courseTitle}`} /></div>
            <ButtonLink href={`/aprender/${d.continueAt.courseId}/aula/${d.continueAt.lessonId}`} className="mt-2 min-h-13 px-7 text-[17px]">Continuar a aula</ButtonLink>
          </div>
        </section>
      )}
      {d.list.length === 0 ? (
        <EmptyState title="Você ainda não tem cursos">Procure um curso no catálogo ou aguarde a matrícula feita pela sua empresa.</EmptyState>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:gap-6 md:grid-cols-3 lg:grid-cols-4">
          {d.list.map((e) => {
            const image = cover(e.course);
            return (
              <article key={e.id} className="group relative flex flex-col bg-surface">
                {image ? <img src={image} alt="" className="aspect-[3/4] w-full bg-surface-2 object-cover" loading="lazy" /> : <TrainingArt title={e.course.title} className="aspect-[3/4] w-full" />}
                <div className="flex flex-1 flex-col p-4 pb-5">
                  <div className="mb-2 flex flex-wrap gap-1.5">
                    <Badge tone="brand">{MODALITIES[e.course.modality]}</Badge>
                    {e.status === "COMPLETED" && <Badge tone="green">Concluído</Badge>}
                    {e.expired && <Badge tone="red">Acesso expirado</Badge>}
                  </div>
                  <h2 className="text-[17px] font-bold leading-snug [font-stretch:100%]">{e.course.title}</h2>
                  <p className="mt-1 text-sm text-muted">
                    {e.course._count.lessons} aula(s){e.course.workloadMinutes ? `, ${Math.round(e.course.workloadMinutes / 60)} h` : ""}, {studyTime(e.secondsStudied)} estudados
                  </p>
                  {e.expiresAt && !e.expired && <p className="mt-1 text-sm text-muted">Acesso até {formatDate(e.expiresAt)}</p>}
                  <div className="mt-auto space-y-3 pt-4">
                    <ProgressBar value={e.progressPercent} label={`Progresso em ${e.course.title}`} />
                    {e.expired ? <p className="text-sm text-muted">Fale com a sua empresa para renovar o acesso.</p> : (
                      <Link href={`/aprender/${e.courseId}`} className="inline-block font-bold text-brand after:absolute after:inset-0 group-hover:underline">
                        {e.progressPercent === 0 ? "Começar" : e.status === "COMPLETED" ? "Revisar" : "Continuar"} →
                      </Link>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}
