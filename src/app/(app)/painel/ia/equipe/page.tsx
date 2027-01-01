import Link from "next/link";
import { requirePermission } from "@/lib/auth/current";
import { can } from "@/lib/rbac/context";
import { aiStatus } from "@/lib/ai";
import { getAiSettings } from "@/server/ai/governance";
import { TEAM_AGENTS } from "@/server/ai/team";
import { Alert, Badge, Card, PageHeader } from "@/components/ui";

export const metadata = { title: "Equipe de agentes" };
export const dynamic = "force-dynamic";

export default async function TeamPage() {
  const ctx = await requirePermission("ai.assistant");
  const status = aiStatus();
  const s = await getAiSettings(ctx.companyId!);
  const authoring = can(ctx, "courses.manage_all") || can(ctx, "courses.manage_own");
  const groups = [
    { title: "Mercado e redes sociais", agents: TEAM_AGENTS.map((a) => ({ icon: a.icon, name: a.name, summary: a.summary, on: s.marketingEnabled, href: `/painel/ia/equipe/${a.slug}` as string | null })) },
    { title: "Ensino e gestão", agents: [
      { icon: "🤖", name: "Assistente administrativo", summary: "Responde perguntas sobre alunos, certificados, desempenho e vendas da escola.", on: s.adminEnabled, href: "/painel/ia" as string | null },
      { icon: "✨", name: "Criador de cursos", summary: "Propõe estrutura, aulas e textos de um curso novo para o professor revisar.", on: s.authoringEnabled, href: authoring ? "/painel/ia/criar-curso" : null },
      { icon: "📝", name: "Gerador de questões", summary: "Cria questões a partir do material. Fica na aba Avaliações de cada curso.", on: s.authoringEnabled, href: authoring ? "/painel/cursos" : null },
      { icon: "🎓", name: "Tutor do aluno", summary: "Tira dúvidas dos alunos com base nas aulas liberadas. Fica dentro de cada curso.", on: s.tutorEnabled, href: null },
    ] },
  ];
  return (
    <div className="space-y-6">
      <PageHeader title="Equipe de agentes" description="Cada agente é um especialista de IA. Eles pesquisam e escrevem para você revisar; nenhum publica ou envia nada sozinho." />
      {!status.available && <Alert tone="error">A inteligência artificial ainda não foi configurada nesta instalação (variáveis AI_PROVIDER e ANTHROPIC_API_KEY). Os agentes só respondem depois disso.</Alert>}
      {groups.map((g) => (
        <section key={g.title} className="space-y-3">
          <h2 className="text-lg font-semibold">{g.title}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {g.agents.map((a) => {
              const on = status.available && s.enabled && a.on;
              return (
                <Card key={a.name} className="flex flex-col gap-2">
                  <div className="flex items-center gap-3">
                    <span aria-hidden className="text-2xl">{a.icon}</span>
                    <h3 className="min-w-0 flex-1 font-semibold">{a.name}</h3>
                    <Badge tone={on ? "green" : "gray"}>{on ? "Ativo" : status.available ? "Desativado" : "Sem IA"}</Badge>
                  </div>
                  <p className="flex-1 text-sm text-muted">{a.summary}</p>
                  {a.href && <Link href={a.href} className="text-sm font-medium text-brand hover:underline" aria-label={`Abrir ${a.name}`}>Abrir</Link>}
                </Card>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
