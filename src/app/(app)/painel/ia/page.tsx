import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/rbac/context";
import { aiStatus } from "@/lib/ai";
import { adminCapabilities, adminConversations } from "@/server/ai/admin-assistant";
import { getConversation } from "@/server/ai/tutor";
import { getAiSettings } from "@/server/ai/governance";
import { AiChat, type ChatMessage } from "@/components/ai-chat";
import { Alert, ButtonLink, Card, PageHeader } from "@/components/ui";

export const metadata = { title: "Assistente de IA" };
export const dynamic = "force-dynamic";

export default async function AdminAssistantPage({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const ctx = await requireAuth();
  if (!can(ctx, "ai.assistant")) {
    if (can(ctx, "ai.manage")) redirect("/painel/ia/configuracoes");
    if (can(ctx, "courses.manage_all") || can(ctx, "courses.manage_own")) redirect("/painel/ia/criar-curso");
    redirect("/painel");
  }
  const sp = await searchParams;
  const status = aiStatus();
  const settings = await getAiSettings(ctx.companyId!);
  const caps = adminCapabilities(ctx);
  const conversations = await adminConversations(ctx);
  let initial: ChatMessage[] = [];
  let conversationId: string | undefined;
  if (sp.c) {
    try {
      const c = await getConversation(ctx, sp.c);
      if (c.agent === "ADMIN") {
        conversationId = c.id;
        initial = c.messages.map((m) => ({ id: m.id, role: m.role as "user" | "assistant", content: m.content, sources: m.sources }));
      }
    } catch { /* ignorada */ }
  }
  return (
    <div className="space-y-4">
      <PageHeader
        title="NEXO Intelligence — Assistente de gestão"
        description="Consultas em linguagem natural sobre os dados da empresa. O assistente só lê dados que o seu cargo pode ver e não altera nada."
        actions={<>
          <ButtonLink variant="secondary" href="/painel/ia">Nova conversa</ButtonLink>
          {can(ctx, "ai.manage") && <ButtonLink variant="secondary" href="/painel/ia/configuracoes">Configurações e consumo</ButtonLink>}
        </>}
      />
      {!status.available ? <Alert tone="error">A inteligência artificial ainda não foi configurada nesta instalação (variáveis AI_PROVIDER e ANTHROPIC_API_KEY).</Alert>
        : !settings.enabled || !settings.adminEnabled ? <Alert tone="error">O assistente administrativo está desativado nas configurações de IA.</Alert>
        : (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_16rem]">
            <Card>
              {status.testMode && <div className="mb-3"><Alert>Modo de teste: nenhuma IA é chamada; o sistema mostra os dados consultados.</Alert></div>}
              <AiChat key={conversationId ?? "nova"} kind="admin" conversationId={conversationId} initial={initial}
                quickActions={[
                  ...(caps.includes("Indicadores gerais")?[{key:"indicadores",label:"Resuma os indicadores gerais"}]:[]),
                  ...(caps.includes("Resumo de vendas")?[{key:"vendas",label:"Analise as vendas"}]:[]),
                  ...(caps.includes("Funil comercial CRM")?[{key:"crm",label:"Analise o funil CRM e os retornos"}]:[]),
                  ...(caps.includes("Automações comerciais")?[{key:"auto",label:"Resuma as automações comerciais"}]:[]),
                  ...(caps.includes("Alunos que precisam de acompanhamento")?[{key:"alunos",label:"Quais alunos precisam de acompanhamento?"}]:[])
                ]}
                placeholder="Ex.: Quais certificados vencem nos próximos 30 dias?" />
            </Card>
            <aside className="space-y-3">
              <Card className="p-4 text-sm">
                <h2 className="mb-2 font-semibold">O que posso consultar</h2>
                <ul className="list-disc space-y-0.5 pl-4 text-muted">{caps.map((c) => <li key={c}>{c}</li>)}</ul>
              </Card>
              <Card className="p-4">
                <h2 className="mb-2 text-sm font-semibold">Conversas anteriores</h2>
                {conversations.length === 0 ? <p className="text-xs text-muted">Nenhuma ainda.</p> : (
                  <ul className="space-y-1 text-sm">{conversations.map((c) => <li key={c.id}><Link href={`/painel/ia?c=${c.id}`} className="block truncate rounded px-2 py-1 hover:bg-surface-2">{c.title}</Link></li>)}</ul>
                )}
              </Card>
            </aside>
          </div>
        )}
    </div>
  );
}
