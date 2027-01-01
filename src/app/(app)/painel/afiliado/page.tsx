import { priceLabel } from "@/lib/price";
import { requirePermission } from "@/lib/auth/current";
import { appUrl } from "@/lib/mail";
import { formatCurrency } from "@/lib/format";
import { coursePrice } from "@/server/commerce";
import { getSettings, maskDoc, myPartner, PARTNER_STATUS } from "@/server/marketplace/partners";
import { affiliateDashboard, partnerStatement } from "@/server/marketplace/payouts";
import { Alert, Badge, Card, PageHeader } from "@/components/ui";
import { CopyLink, PartnerForm } from "@/components/marketplace-forms";
import { BalanceAndPayouts, Stat } from "@/components/partner-statement";

export const metadata = { title: "Painel do afiliado" };

export default async function AffiliatePage() {
  const ctx = await requirePermission("affiliate.self");
  const st = await getSettings(ctx.companyId!);
  const p = await myPartner(ctx);
  if (!p?.affiliateStatus) {
    return (
      <>
        <PageHeader title="Programa de afiliados" description="Divulgue cursos da escola com seu link exclusivo e receba comissão pelas vendas confirmadas." />
        {!st.affiliatesEnabled ? <Alert>O programa de afiliados ainda não está habilitado nesta escola.</Alert> : (
          <Card className="max-w-2xl space-y-3">
            <p className="text-sm text-muted">A indicação vale por {st.affiliateCookieDays} dias após o clique no seu link (último clique). Compras feitas por você mesmo não geram comissão.</p>
            <PartnerForm kind="affiliate" p={p} />
          </Card>
        )}
      </>
    );
  }
  const [dash, s] = await Promise.all([affiliateDashboard(ctx), partnerStatement(ctx, { role: "AFFILIATE" })]);
  const approved = p.affiliateStatus === "APPROVED";
  return (
    <>
      <PageHeader title="Painel do afiliado" description={`${p.tradeName} · código ${p.affiliateCode} · ${p.documentType} ${maskDoc(p)}`} actions={<span className="self-center"><Badge tone={approved ? "green" : p.affiliateStatus === "PENDING" ? "amber" : "red"}>{PARTNER_STATUS[p.affiliateStatus]}</Badge></span>} />
      {p.affiliateStatus === "PENDING" && <div className="mb-4"><Alert>Seu cadastro está em análise. Os links passam a valer depois da aprovação.</Alert></div>}
      {(p.affiliateStatus === "SUSPENDED" || p.affiliateStatus === "REJECTED") && <div className="mb-4"><Alert tone="error">{PARTNER_STATUS[p.affiliateStatus]}{p.statusNote ? `: ${p.statusNote}` : ""}</Alert></div>}
      {dash && (
        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Cliques (30 dias)" value={`${dash.clicks30}`} hint={`${dash.clicksAll} no total`} />
          <Stat label="Vendas confirmadas" value={`${dash.paid}`} />
          <Stat label="Canceladas/estornadas" value={`${dash.refunded}`} />
          <Stat label="Conversão" value={dash.conversion === null ? "—" : `${(dash.conversion * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`} hint="vendas ÷ cliques" />
        </div>
      )}
      {approved && dash && (
        <Card className="mb-4 space-y-3">
          <h2 className="text-lg font-semibold">Seus links</h2>
          {dash.products.length === 0 ? <p className="text-sm text-muted">Nenhum curso está liberado para afiliados no momento.</p> : dash.products.map((c) => (
            <div key={c.id} className="space-y-1 border-b border-line pb-3 last:border-0">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="font-medium">{c.title}</span>
                <span className="text-muted">{priceLabel(coursePrice(c))} · comissão {(c.affiliateBp! / 100).toLocaleString("pt-BR")}%</span>
              </div>
              <CopyLink url={appUrl(`/a/${p.affiliateCode}?c=${c.slug}`)} />
            </div>
          ))}
        </Card>
      )}
      {s && <BalanceAndPayouts s={s} releaseDays={st.releaseDays} approved={approved} />}
      <Card className="mt-4">
        <details><summary className="cursor-pointer font-semibold">Dados do cadastro</summary><div className="mt-3 max-w-2xl"><PartnerForm kind="affiliate" p={p} /></div></details>
      </Card>
    </>
  );
}
