import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/rbac/context";
import { myLearning } from "@/server/learning";
import { MODALITIES } from "@/server/courses";
import { formatDate } from "@/lib/format";
import { Badge, ButtonLink, Card, EmptyState, PageHeader } from "@/components/ui";
import { ProgressBar, studyTime } from "@/components/progress";

export const metadata = { title: "Meus cursos" };

export default async function MyCoursesPage() {
  const ctx = await requireAuth();
  if (!can(ctx, "learning.self")) redirect("/sem-permissao");
  const d = await myLearning(ctx);
  return (
    <>
      <PageHeader title="Meus cursos" description={`Tempo de estudo registrado: ${studyTime(d.secondsStudied)}`} actions={<ButtonLink variant="secondary" href="/aprender/catalogo">Ver catálogo</ButtonLink>} />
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
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {d.list.map((e) => (
            <Card key={e.id} className="flex flex-col">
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
        </div>
      )}
    </>
  );
}
