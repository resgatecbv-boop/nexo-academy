import { requirePermission } from "@/lib/auth/current";
import { formatDateTime } from "@/lib/format";
import { Alert, Badge, Card, EmptyState, PageHeader, Table, Td, Th } from "@/components/ui";
import { listIntegrations, PROVIDER_LABEL } from "@/server/external-sales";
import { ConnectForm, MapForm, RemoveForm, ToggleForm, UnmapForm } from "./forms";

export const metadata = { title: "Hotmart, Kiwify e Eduzz" };

const EVENTS: Record<string, string> = {
  HOTMART: "Em Hotmart › Ferramentas › Webhook, crie um webhook (versão 2.0.0) com esta URL e marque: Compra aprovada, Compra completa, Reembolso, Chargeback e Compra cancelada.",
  KIWIFY: "Em Kiwify › Apps › Webhooks, crie um webhook com esta URL para os produtos desejados e marque: Compra aprovada, Reembolso e Chargeback.",
  EDUZZ: "Em Eduzz › Desenvolvedores › Webhook, crie um webhook com esta URL, escolha a chave secreta e marque: Fatura paga, Reembolsada, Chargeback e Cancelada.",
};
const STATUS: Record<string, ["green" | "red" | "gray", string]> = { APPROVED: ["green", "Liberado"], REVOKED: ["gray", "Encerrado"], FAILED: ["red", "Falhou"] };

export default async function IntegrationsPage() {
  const ctx = await requirePermission("company.settings");
  if (!ctx.companyId) return <EmptyState title="Nenhuma empresa ativa" />;
  const { integrations, courses, sales } = await listIntegrations(ctx);
  return (
    <>
      <PageHeader title="Hotmart, Kiwify e Eduzz" description="Quem compra nessas plataformas recebe acesso aqui na hora: a conta é criada, o curso é liberado e o aluno recebe o e-mail para criar a senha. Reembolso ou chargeback encerra o acesso." />
      <div className="space-y-4">
        {integrations.map((i) => (
          <Card key={i.provider} className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold">{i.label}</h2>
              <Badge tone={!i.connected ? "gray" : i.active ? "green" : "red"}>{!i.connected ? "Desconectado" : i.active ? "Ligado" : "Pausado"}</Badge>
              {i.connected && <div className="ml-auto flex gap-2"><ToggleForm provider={i.provider} active={i.active} /><RemoveForm provider={i.provider} label={i.label} /></div>}
            </div>
            {i.url && (
              <div className="space-y-1 text-sm">
                <p className="font-medium">URL do webhook</p>
                <code className="block break-all rounded-lg bg-surface-2 px-3 py-2 text-xs">{i.url}</code>
                <p className="text-muted">{EVENTS[i.provider]}</p>
              </div>
            )}
            <ConnectForm provider={i.provider} connected={i.connected} />
            {i.connected && (
              <div className="space-y-3 border-t border-line pt-4">
                <h3 className="font-semibold">Produtos vinculados</h3>
                {i.products.length === 0 ? <Alert>Nenhum produto vinculado: vendas da {i.label} ainda não liberam cursos.</Alert> : (
                  <ul className="divide-y divide-line text-sm">
                    {i.products.map((p) => <li key={p.id} className="flex items-center justify-between gap-3 py-2"><span>Produto <b>{p.externalProductId}</b> → {p.course.title}</span><UnmapForm id={p.id} /></li>)}
                  </ul>
                )}
                <MapForm provider={i.provider} courses={courses} />
              </div>
            )}
          </Card>
        ))}
        <Card className="space-y-3">
          <h2 className="text-lg font-semibold">Últimas vendas recebidas</h2>
          {sales.length === 0 ? <p className="text-sm text-muted">Nenhuma venda recebida ainda.</p> : (
            <Table>
              <thead><tr><Th>Quando</Th><Th>Plataforma</Th><Th>Comprador</Th><Th>Transação / produto</Th><Th>Situação</Th></tr></thead>
              <tbody>
                {sales.map((s) => (
                  <tr key={s.id}>
                    <Td>{formatDateTime(s.updatedAt)}</Td>
                    <Td>{PROVIDER_LABEL[s.provider]}</Td>
                    <Td>{s.email}</Td>
                    <Td className="text-xs">{s.transactionId}<br /><span className="text-muted">{s.externalProductId}</span></Td>
                    <Td><Badge tone={STATUS[s.status][0]}>{STATUS[s.status][1]}</Badge>{s.error && <p className="mt-1 text-xs text-red-600">{s.error}</p>}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      </div>
    </>
  );
}
