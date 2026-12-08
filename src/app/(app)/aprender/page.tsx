import { academyCover, academyBanner, academyLogo } from "@/lib/academy-art";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/rbac/context";
import { myLearning } from "@/server/learning";
import { MODALITIES } from "@/server/courses";
import { formatDate } from "@/lib/format";
import { Badge, ButtonLink, Card, EmptyState } from "@/components/ui";
import { imageUrl } from "@/server/sales-images";
import { ProgressBar, studyTime } from "@/components/progress";

export const metadata = { title: "Meus cursos" };

export default async function MyCoursesPage() {
  const ctx = await requireAuth();
  if (!can(ctx, "learning.self")) redirect("/sem-permissao");
  const d = await myLearning(ctx);
  return (
    <div className="min-h-screen rounded-2xl bg-[#101114] p-4 text-white sm:p-7">
      <nav className="mb-6 flex flex-wrap gap-5 border-b border-white/10 pb-4 text-sm font-semibold"><img src={academyLogo} alt="Nexo Academy" className="w-36 object-contain"/><Link href="/aprender/catalogo" className="text-zinc-300">Explorar</Link><Link href="/aprender" className="text-white">Minha biblioteca</Link><Link href="/mentorias" className="text-zinc-300">Mentorias</Link><Link href="/certificados" className="text-zinc-300">Certificados</Link></nav>
      <section className="mb-8 rounded-2xl border border-white/10 bg-[radial-gradient(ellipse_at_top_right,#9a3412,transparent_65%)] bg-zinc-900 p-6 text-white sm:p-10"><p className="text-xs font-bold uppercase tracking-widest text-orange-400">Nexo Academy · Minha aprendizagem</p><h1 className="mt-3 text-4xl font-black sm:text-5xl">Minha biblioteca</h1><p className="mt-2 text-sm text-zinc-300">Tempo de estudo registrado: {studyTime(d.secondsStudied)}</p><div className="mt-5"><ButtonLink href="/aprender/catalogo">Explorar catálogo</ButtonLink></div></section>
      <div className="mb-7 grid grid-cols-3 gap-3">{[{title:"Em andamento",value:d.inProgress.length},{title:"Concluídos",value:d.completed.length},{title:"Certificados",value:d.certificates}].map(k=><div key={k.title} className="rounded-xl border border-white/10 bg-zinc-900 p-4"><p className="text-xs text-zinc-400">{k.title}</p><p className="mt-1 text-3xl font-black text-white">{k.value}</p></div>)}</div>
      {d.continueAt && (
        <div className="mb-8 flex flex-wrap items-center gap-4 rounded-xl border border-orange-500/30 bg-zinc-900 p-5">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-orange-400">Continuar estudando</p>
            <p className="mt-1 font-semibold">{d.continueAt.courseTitle}</p>
            <p className="text-sm text-zinc-300">{d.continueAt.lessonTitle}</p>
          </div>
          <ButtonLink href={`/aprender/${d.continueAt.courseId}/aula/${d.continueAt.lessonId}`}>Continuar</ButtonLink>
        </div>
      )}
      {d.list.length === 0 ? (
        <EmptyState title="Você ainda não tem cursos">Procure um curso no catálogo ou aguarde a matrícula feita pela sua empresa.</EmptyState>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {d.list.map((e) => (
            <article key={e.id} className="group flex flex-col overflow-hidden rounded-xl border border-white/10 bg-zinc-900">
              <div className="relative aspect-[3/4] overflow-hidden bg-gradient-to-br from-orange-950 via-zinc-800 to-black">{(imageUrl("curso",e.course.id,e.course.coverKey,e.course.coverVersion) ?? academyCover(e.course.title))?<img src={(imageUrl("curso",e.course.id,e.course.coverKey,e.course.coverVersion) ?? academyCover(e.course.title))!} alt="" className="size-full object-cover transition-transform group-hover:scale-105 motion-reduce:transition-none" loading="lazy"/>:<div className="flex h-full flex-col justify-end p-5"><p className="text-xs font-bold tracking-widest text-orange-400">NEXO ACADEMY</p><p className="mt-2 text-xl font-black">{e.course.title}</p></div>}</div><div className="flex flex-1 flex-col p-5">
              <div className="mb-3 flex flex-wrap gap-1.5">
                <Badge tone="brand">{MODALITIES[e.course.modality]}</Badge>
                {e.status === "COMPLETED" && <Badge tone="green">Concluído</Badge>}
                {e.expired && <Badge tone="red">Acesso expirado</Badge>}
              </div>
              <h2 className="font-semibold leading-snug">{e.course.title}</h2>
              <p className="mt-1 text-xs text-zinc-400">
                {e.course._count.lessons} aula(s){e.course.workloadMinutes ? ` · ${Math.round(e.course.workloadMinutes / 60)} h` : ""} · {studyTime(e.secondsStudied)} estudados
              </p>
              <div className="mt-4"><ProgressBar value={e.progressPercent} label={`Progresso em ${e.course.title}`} /></div>
              {e.expiresAt && !e.expired && <p className="mt-2 text-xs text-zinc-400">Acesso até {formatDate(e.expiresAt)}</p>}
              <div className="mt-auto pt-4">
                {e.expired ? <p className="text-sm text-zinc-300">Fale com a sua empresa para renovar o acesso.</p> : (
                  <Link href={`/aprender/${e.courseId}`} className="text-sm font-semibold text-brand hover:underline">
                    {e.progressPercent === 0 ? "Começar curso →" : e.status === "COMPLETED" ? "Revisar conteúdo →" : "Abrir curso →"}
                  </Link>
                )}
              </div>
            </div></article>
          ))}
        </div>
      )}
    </div>
  );
}
