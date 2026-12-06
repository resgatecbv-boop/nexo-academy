import { requirePermission } from "@/lib/auth/current";
import { formatDateTime } from "@/lib/format";
import { listDomains, VERIFY_PREFIX } from "@/server/saas/domains";
import { Alert, Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { CopyLink } from "@/components/marketplace-forms";
import { DomainActions, DomainForm } from "@/components/saas-forms";

export const metadata = { title: "Domínios" };

export default async function DomainsPage() {
  const ctx = await requirePermission("company.settings");
  const { domains, primary, subdomain, allowed } = await listDomains(ctx);
  return (
    <>
      <PageHeader title="Domínios" description="Endereços que abrem o site e a vitrine desta empresa." />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-4">
          {!allowed && <Alert>O plano atual não inclui domínio próprio. Você pode pedir a troca de plano em Meu plano.</Alert>}
          {allowed && <Card className="space-y-3"><h2 className="text-lg font-semibold">Adicionar domínio próprio</h2><DomainForm /></Card>}
          {domains.length === 0 ? <EmptyState title="Nenhum domínio próprio">{allowed ? "Adicione um endereço como cursos.suaempresa.com.br." : null}</EmptyState> : domains.map((d) => (
            <Card key={d.id} className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="break-all text-lg font-semibold">{d.domain}</h2>
                <div className="flex gap-2">{d.domain === primary && <Badge tone="brand">Principal</Badge>}<Badge tone={d.status === "VERIFIED" ? "green" : "amber"}>{d.status === "VERIFIED" ? "Verificado" : "Aguardando DNS"}</Badge></div>
              </div>
              {d.status !== "VERIFIED" && (
                <div className="space-y-2 text-sm">
                  <p>1. No provedor de DNS do domínio, crie um registro <strong>TXT</strong>:</p>
                  <div className="grid gap-2 sm:grid-cols-[6rem_1fr] sm:items-center"><span className="text-muted">Nome</span><CopyLink url={`${VERIFY_PREFIX}.${d.domain}`} /><span className="text-muted">Valor</span><CopyLink url={`nexo-verificacao=${d.token}`} /></div>
                  <p>2. Aponte o domínio para o servidor da plataforma (registro CNAME ou A informado pela hospedagem).</p>
                  <p>3. Clique em Verificar. A propagação do DNS pode levar algumas horas.</p>
                  {d.lastError && <Alert tone="error">{d.lastError}{d.lastCheckAt ? ` (consulta de ${formatDateTime(d.lastCheckAt)})` : ""}</Alert>}
                </div>
              )}
              {d.status === "VERIFIED" && <p className="text-sm text-muted">Verificado em {formatDateTime(d.verifiedAt)}. O certificado HTTPS depende da hospedagem em que a plataforma estiver publicada.</p>}
              <DomainActions id={d.id} verified={d.status === "VERIFIED"} primary={d.domain === primary} />
            </Card>
          ))}
        </div>
        <Card className="h-fit space-y-2">
          <h2 className="font-semibold">Endereço da plataforma</h2>
          {subdomain ? <><p className="text-sm text-muted">Sempre disponível, sem configuração:</p><CopyLink url={`https://${subdomain}`} /></> : <p className="text-sm text-muted">Os subdomínios da plataforma ainda não foram configurados nesta instalação (variável PLATFORM_BASE_DOMAIN).</p>}
        </Card>
      </div>
    </>
  );
}
