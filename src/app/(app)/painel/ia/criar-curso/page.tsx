import Link from "next/link";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/rbac/context";
import { forbidden } from "@/lib/errors";
import { aiStatus } from "@/lib/ai";
import { LEVELS } from "@/server/courses";
import { listDrafts } from "@/server/ai/authoring";
import { getAiSettings } from "@/server/ai/governance";
import { GenerateCourseForm } from "@/components/ai-forms";
import { Alert, Badge, Card, PageHeader } from "@/components/ui";
import { formatDateTime } from "@/lib/format";

export const metadata = { title: "Criar curso com IA" };

export default async function CourseBuilderPage() {
  const ctx = await requireAuth();
  if (!can(ctx, "courses.manage_all") && !can(ctx, "courses.manage_own")) throw forbidden();
  const status = aiStatus();
  const settings = await getAiSettings(ctx.companyId!);
  const drafts = await listDrafts(ctx, "COURSE");
  const st = { PENDING_REVIEW: ["Aguardando revisão", "amber"], APPLIED: ["Curso criado", "green"], DISCARDED: ["Descartado", "gray"] } as const;
  return (
    <div className="space-y-4">
      <PageHeader title="Criar curso com IA" description="A IA propõe estrutura, aulas, textos e glossário. Você revisa a proposta; o curso é criado como rascunho e só é publicado por você." />
      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
        <Card>
          {!status.available ? <Alert tone="error">A inteligência artificial ainda não foi configurada nesta instalação.</Alert>
            : !settings.enabled || !settings.authoringEnabled ? <Alert tone="error">A criação de conteúdo com IA está desativada nas configurações.</Alert>
            : <>
              {status.testMode && <div className="mb-3"><Alert>Modo de teste: a proposta é um modelo fixo, sem IA, só para testar o fluxo.</Alert></div>}
              <GenerateCourseForm levels={LEVELS} />
            </>}
        </Card>
        <Card className="h-fit p-0">
          <h2 className="border-b border-line px-4 py-3 font-semibold">Propostas recentes</h2>
          {drafts.length === 0 ? <p className="p-4 text-sm text-muted">Nenhuma proposta gerada.</p> : (
            <ul className="divide-y divide-line">
              {drafts.map((d) => {
                const topic = (d.input as { topic?: string }).topic ?? "Curso";
                return (
                  <li key={d.id} className="flex items-center gap-2 px-4 py-3 text-sm">
                    <div className="min-w-0 flex-1">
                      <Link href={`/painel/ia/criar-curso/${d.id}`} className="block truncate font-medium hover:text-brand">{topic}</Link>
                      <p className="text-xs text-muted">{formatDateTime(d.createdAt)} · {d.createdBy.name}</p>
                    </div>
                    <Badge tone={st[d.status][1]}>{st[d.status][0]}</Badge>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
