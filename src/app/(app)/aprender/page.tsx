import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/rbac/context";
import { learningBrand } from "@/server/learning-brand";
import { myLearning } from "@/server/learning";
import { MODALITIES } from "@/server/courses";
import { formatDate } from "@/lib/format";
import { Badge, ButtonLink, Card, EmptyState } from "@/components/ui";
import { imageUrl } from "@/server/sales-images";
import { CourseCover } from "@/components/course-card";
import { ProgressBar, studyTime } from "@/components/progress";

export const metadata = { title: "Meus cursos" };

export default async function MyCoursesPage() {
  const ctx = await requireAuth();
  if (!ctx.companyId || !can(ctx, "learning.self")) redirect("/sem-permissao");
  const [d, brand] = await Promise.all([myLearning(ctx),learningBrand(ctx.companyId)]);
  const cover=brand.featured ? imageUrl("curso",brand.featured.id,brand.featured.coverKey,brand.featured.coverVersion):null;
  return (
    <>
      <section className="relative isolate mb-8 overflow-hidden rounded-3xl bg-[#161315] px-6 py-10 text-white shadow-xl sm:px-10 sm:py-14">
        {cover && <img src={cover} alt="" className="absolute inset-0 -z-20 size-full object-cover"/>}
        <div aria-hidden className={cover?"absolute inset-0 -z-10 bg-gradient-to-r from-black/95 to-black/45":"absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_90%_10%,#a84314,transparent_65%)]"} />
        <p className="mb-3 text-xs font-bold uppercase tracking-[.22em] text-orange-300">Nexo Academy · Minha jornada</p>
        <h1 className="max-w-2xl text-3xl font-black tracking-tight sm:text-5xl">{brand.title}</h1>
        <p className="mt-3 max-w-xl text-sm leading-relaxed text-white/80 sm:text-base">{brand.subtitle}</p>
        <div className="mt-6 flex flex-wrap gap-3"><ButtonLink href="/aprender/catalogo">Explorar catálogo</ButtonLink><Link href="/certificados" className="rounded-xl border border-white/30 px-4 py-2.5 text-sm font-semibold hover:bg-white/10">Meus certificados</Link></div>
        <div className="mt-8 grid grid-cols-3 gap-3 border-t border-white/15 pt-5">{[{label:"Em andamento",value:d.inProgress.length},{label:"Concluídos",value:d.completed.length},{label:"Tempo de estudo",value:studyTime(d.secondsStudied)}].map(s=><div key={s.label}><p className="text-xl font-bold sm:text-2xl">{s.value}</p><p className="text-xs text-white/70">{s.label}</p></div>)}</div>
      </section>
      {d.continueAt && (
        <Card className="mb-6 flex flex-wrap items-center gap-4 border-brand/40 bg-brand-soft/40">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-strong">Continuar estudando</p>
            <p className="mt-1 font-semibold">{d.continueAt.courseTitle}</p>
            <p className="text-sm text-muted">{d.continueAt.lessonTitle}</p>
          </div>
          <ButtonLink href={`/aprender/${d.continueAt.courseId}/aula/${d.continueAt.lessonId}`}>Continuar</ButtonLink>
        </Card>
      )}
      {d.list.length === 0 ? (
        <EmptyState title="Você ainda não tem cursos">Procure um curso no catálogo ou aguarde a matrícula feita pela sua empresa.</EmptyState>
      ) : (
        <section aria-label="Minha biblioteca"><h2 className="mb-4 text-xl font-bold">Minha biblioteca</h2><div className="grid auto-cols-[minmax(245px,32%)] grid-flow-col gap-4 overflow-x-auto overscroll-x-contain pb-4 [scroll-snap-type:x_mandatory]">
          {d.list.map((e) => (
            <Card key={e.id} className="flex min-w-0 flex-col [scroll-snap-align:start]">
              <CourseCover title={e.course.title} label={MODALITIES[e.course.modality]} image={imageUrl("curso", e.courseId, e.course.coverKey, e.course.coverVersion)} className="mb-3" />
              <div className="mb-3 flex flex-wrap gap-1.5">
                <Badge tone="brand">{MODALITIES[e.course.modality]}</Badge>
                {e.status === "COMPLETED" && <Badge tone="green">Concluído</Badge>}
                {e.expired && <Badge tone="red">Acesso expirado</Badge>}
              </div>
              <h2 className="font-semibold leading-snug">{e.course.title}</h2>
              <p className="mt-1 text-xs text-muted">
                {e.course._count.lessons} aula(s){e.course.workloadMinutes ? ` · ${Math.round(e.course.workloadMinutes / 60)} h` : ""} · {studyTime(e.secondsStudied)} estudados
              </p>
              <div className="mt-4"><ProgressBar value={e.progressPercent} label={`Progresso em ${e.course.title}`} /></div>
              {e.expiresAt && !e.expired && <p className="mt-2 text-xs text-muted">Acesso até {formatDate(e.expiresAt)}</p>}
              <div className="mt-auto pt-4">
                {e.expired ? <p className="text-sm text-muted">Fale com a sua empresa para renovar o acesso.</p> : (
                  <Link href={`/aprender/${e.courseId}`} className="text-sm font-semibold text-brand hover:underline">
                    {e.progressPercent === 0 ? "Começar curso →" : e.status === "COMPLETED" ? "Revisar conteúdo →" : "Abrir curso →"}
                  </Link>
                )}
              </div>
            </Card>
          ))}
        </div></section>
      )}
    </>
  );
}
