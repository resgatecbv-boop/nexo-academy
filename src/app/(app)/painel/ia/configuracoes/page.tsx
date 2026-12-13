import { requirePermission } from "@/lib/auth/current";
import { usageReport, AGENT_LABELS } from "@/server/ai/governance";
import { Alert, Card, PageHeader, Table, Td, Th } from "@/components/ui";
import { AiSettingsForm } from "./form";

export const metadata = { title: "Configurações de IA" };
export const dynamic = "force-dynamic";

const n = (v: number) => v.toLocaleString("pt-BR");
const usd = (micros: number) => (micros / 1_000_000).toLocaleString("pt-BR", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 4 });

export default async function AiSettingsPage() {
  const ctx = await requirePermission("ai.manage");
  const r = await usageReport(ctx);
  const pct = r.settings.monthlyTokenLimit ? Math.min(100, Math.round((r.total.tokens / r.settings.monthlyTokenLimit) * 100)) : 100;
  return (
    <div className="space-y-4">
      <PageHeader title="Inteligência artificial" description="Ative ou desative recursos, defina limites e acompanhe o consumo do mês." />
      {!r.status.available ? (
        <Alert tone="error">Nenhum provedor de IA configurado nesta instalação. Defina AI_PROVIDER=openai e OPENAI_API_KEY no servidor (ou configure Anthropic).</Alert>
      ) : r.status.testMode ? (
        <Alert>Modo de teste ativo (AI_PROVIDER=teste): nenhuma IA é chamada e o custo é zero. Use só em desenvolvimento.</Alert>
      ) : (
        <Alert tone="success">Provedor: {r.status.provider === "openai" ? "OpenAI" : "Anthropic"} · modelo {r.status.model}. A chave fica somente no servidor.</Alert>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card><h2 className="mb-3 font-semibold">Recursos e limites</h2><AiSettingsForm values={r.settings} /></Card>
        <Card className="space-y-4">
          <h2 className="font-semibold">Consumo deste mês</h2>
          <div>
            <div className="mb-1 flex justify-between text-sm"><span>{n(r.total.tokens)} de {n(r.settings.monthlyTokenLimit)} tokens</span><span>{pct}%</span></div>
            <div className="h-2 rounded-full bg-surface-2"><div className="h-2 rounded-full bg-brand" style={{ width: `${pct}%` }} /></div>
          </div>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div><dt className="text-muted">Solicitações</dt><dd className="text-lg font-semibold">{n(r.total.requests)}</dd></div>
            <div><dt className="text-muted">Custo estimado</dt><dd className="text-lg font-semibold">{usd(r.total.costMicros)}</dd></div>
          </dl>
          <p className="text-xs text-muted">Estimativa pela tabela pública de preços do modelo. O valor oficial é o da fatura do provedor.</p>
        </Card>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-0">
          <h2 className="border-b border-line px-4 py-3 font-semibold">Por recurso</h2>
          {r.byAgent.length === 0 ? <p className="p-4 text-sm text-muted">Sem uso neste mês.</p> : (
            <Table><thead><tr><Th>Recurso</Th><Th>Solicitações</Th><Th>Tokens</Th><Th>Custo est.</Th></tr></thead>
              <tbody>{r.byAgent.map((a) => <tr key={a.agent}><Td>{AGENT_LABELS[a.agent]}</Td><Td>{n(a.requests)}</Td><Td>{n(a.tokens)}</Td><Td>{usd(a.costMicros)}</Td></tr>)}</tbody></Table>
          )}
        </Card>
        <Card className="p-0">
          <h2 className="border-b border-line px-4 py-3 font-semibold">Usuários que mais usaram</h2>
          {r.byUser.length === 0 ? <p className="p-4 text-sm text-muted">Sem uso neste mês.</p> : (
            <Table><thead><tr><Th>Usuário</Th><Th>Solicitações</Th><Th>Tokens</Th></tr></thead>
              <tbody>{r.byUser.map((u, i) => <tr key={i}><Td>{u.name}</Td><Td>{n(u.requests)}</Td><Td>{n(u.tokens)}</Td></tr>)}</tbody></Table>
          )}
        </Card>
      </div>
    </div>
  );
}
