import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth/current";
import { aiStatus } from "@/lib/ai";
import { getAiSettings } from "@/server/ai/governance";
import { teamAgent, teamConversation, teamConversations } from "@/server/ai/team";
import { AiChat } from "@/components/ai-chat";
import { Alert, ButtonLink, Card, PageHeader } from "@/components/ui";

type Props = { params: Promise<{ agente: string }>; searchParams: Promise<{ c?: string }> };

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props) {
  return { title: teamAgent((await params).agente)?.name ?? "Equipe de agentes" };
}

export default async function TeamAgentPage({ params, searchParams }: Props) {
  const ctx = await requirePermission("ai.assistant");
  const def = teamAgent((await params).agente);
  if (!def) notFound();
  const { c } = await searchParams;
  const status = aiStatus();
  const settings = await getAiSettings(ctx.companyId!);
  const conversations = await teamConversations(ctx, def.agent);
  const current = c ? await teamConversation(ctx, def.agent, c) : null;
  const base = `/painel/ia/equipe/${def.slug}`;
  return (
    <div className="space-y-4">
      <PageHeader title={def.name} description={def.summary}
        actions={<><ButtonLink variant="secondary" href="/painel/ia/equipe">Ver equipe</ButtonLink><ButtonLink variant="secondary" href={base}>Nova conversa</ButtonLink></>} />
      {!status.available ? <Alert tone="error">A inteligência artificial ainda não foi configurada nesta instalação (variáveis AI_PROVIDER e ANTHROPIC_API_KEY).</Alert>
        : !settings.enabled || !settings.marketingEnabled ? <Alert tone="error">Este agente está desativado nas configurações de IA.</Alert>
        : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_16rem]">
            <Card>
              {status.testMode && <div className="mb-3"><Alert>Modo de teste: nenhuma IA é chamada e nada é pesquisado na internet.</Alert></div>}
              <AiChat key={`${def.slug}-${current?.id ?? "nova"}`} kind="agent" agent={def.slug} conversationId={current?.id} initial={current?.messages ?? []}
                placeholder={def.placeholder} quickActions={def.suggestions.map((s) => ({ key: s.label, label: s.label, prompt: s.prompt }))} />
            </Card>
            <Card className="h-fit p-4">
              <h2 className="mb-2 text-sm font-semibold">Conversas anteriores</h2>
              {conversations.length === 0 ? <p className="text-xs text-muted">Nenhuma ainda.</p> : (
                <ul className="space-y-1 text-sm">{conversations.map((x) => <li key={x.id}><Link href={`${base}?c=${x.id}`} className="block truncate rounded px-2 py-1 hover:bg-surface-2">{x.title}</Link></li>)}</ul>
              )}
            </Card>
          </div>
        )}
    </div>
  );
}
