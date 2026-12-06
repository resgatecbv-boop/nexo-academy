import Link from "next/link";
import { requireAuth } from "@/lib/auth/current";
import { getCourseDraft } from "@/server/ai/authoring";
import { LEVELS } from "@/server/courses";
import { discardDraftAction } from "@/app/actions/ai";
import { ApplyCourseForm } from "@/components/ai-forms";
import { ConfirmButton } from "@/components/form";
import { Alert, ButtonLink, Card, PageHeader } from "@/components/ui";
import { RichText } from "@/components/ai-chat";
import { formatDateTime } from "@/lib/format";

export const metadata = { title: "Revisar proposta de curso" };

function codeFrom(title: string) {
  const letters = title.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().split(/[^A-Z0-9]+/).filter((w) => w.length > 2).map((w) => w.slice(0, 3)).join("").slice(0, 9);
  return `${letters || "CURSO"}-IA`;
}

export default async function CourseDraftPage({ params }: { params: Promise<{ draftId: string }> }) {
  const ctx = await requireAuth();
  const { draftId } = await params;
  const d = await getCourseDraft(ctx, draftId);
  const c = d.course;
  const total = c.modules.reduce((n, m) => n + m.lessons.reduce((k, l) => k + (l.durationMinutes || 0), 0), 0);
  return (
    <div className="space-y-4">
      <PageHeader title={c.title} description={`Proposta gerada em ${formatDateTime(d.createdAt)} · ${d.request.workloadHours} h pedidas · ${Math.round(total / 6) / 10} h distribuídas nas aulas · ${LEVELS[d.request.level]}`}
        actions={<ButtonLink variant="secondary" href="/painel/ia/criar-curso">Voltar</ButtonLink>} />
      {d.testMode && <Alert>Proposta criada em modo de teste (sem IA).</Alert>}
      <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <Card className="space-y-3 text-sm">
            {c.subtitle && <p className="text-base font-medium">{c.subtitle}</p>}
            <section><h2 className="font-semibold">Descrição</h2><RichText text={c.description} /></section>
            <section><h2 className="font-semibold">Objetivos</h2><RichText text={c.objectives} /></section>
            <section><h2 className="font-semibold">Público-alvo</h2><p>{c.targetAudience}</p></section>
            {c.prerequisites && <section><h2 className="font-semibold">Pré-requisitos</h2><p>{c.prerequisites}</p></section>}
            <section><h2 className="font-semibold">Conteúdo programático</h2><RichText text={c.syllabus} /></section>
          </Card>
          {c.modules.map((m, mi) => (
            <Card key={mi} className="p-0">
              <div className="border-b border-line px-4 py-3"><h2 className="font-semibold">Módulo {mi + 1}: {m.title}</h2>{m.description && <p className="text-sm text-muted">{m.description}</p>}</div>
              <div className="divide-y divide-line">
                {m.lessons.map((l, li) => (
                  <details key={li} className="px-4 py-3">
                    <summary className="cursor-pointer text-sm font-medium">{mi + 1}.{li + 1} {l.title} <span className="font-normal text-muted">· {l.durationMinutes} min</span></summary>
                    {l.summary && <p className="mt-2 text-sm text-muted">{l.summary}</p>}
                    <div className="mt-2 text-sm"><RichText text={l.content} /></div>
                  </details>
                ))}
              </div>
            </Card>
          ))}
          {c.glossary.length > 0 && (
            <Card className="text-sm"><h2 className="mb-2 font-semibold">Glossário</h2><dl className="space-y-1">{c.glossary.map((g, i) => <div key={i}><dt className="inline font-medium">{g.term}: </dt><dd className="inline">{g.definition}</dd></div>)}</dl></Card>
          )}
        </div>
        <aside className="space-y-4">
          {c.reviewNotes.length > 0 && (
            <Card className="text-sm"><h2 className="mb-2 font-semibold">Pontos para o professor verificar</h2><ul className="list-disc space-y-1 pl-4">{c.reviewNotes.map((n, i) => <li key={i}>{n}</li>)}</ul></Card>
          )}
          <Card>
            {d.status === "PENDING_REVIEW" ? (
              <div className="space-y-4">
                <p className="text-sm text-muted">O curso será criado como <strong>rascunho</strong>, com os módulos, as aulas e os textos acima. Revise e edite tudo no editor de cursos antes de publicar.</p>
                <ApplyCourseForm draftId={d.id} suggestedCode={codeFrom(c.title)} />
                <form action={discardDraftAction}><input type="hidden" name="draftId" value={d.id} /><ConfirmButton variant="secondary" message="Descartar esta proposta?">Descartar proposta</ConfirmButton></form>
              </div>
            ) : d.status === "APPLIED" && d.courseId ? (
              <p className="text-sm">Curso criado a partir desta proposta. <Link className="text-brand hover:underline" href={`/painel/cursos/${d.courseId}`}>Abrir o curso</Link></p>
            ) : <p className="text-sm text-muted">Proposta descartada.</p>}
          </Card>
        </aside>
      </div>
    </div>
  );
}
