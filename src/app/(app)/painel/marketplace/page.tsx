import Link from "next/link";
import { requirePermission } from "@/lib/auth/current";
import { formatDate } from "@/lib/format";
import { getSettings, listPartners, maskDoc, PARTNER_STATUS, PAYOUT_ACCOUNT } from "@/server/marketplace/partners";
import { affiliateReport } from "@/server/marketplace/affiliates";
import { Badge, ButtonLink, Card, EmptyState, PageHeader, Table, Td, Th } from "@/components/ui";
import { PartnerStatusForm, SettingsForm, ShareForm } from "@/components/marketplace-forms";

export const metadata = { title: "Marketplace" };

const tone = (s: string | null) => (s === "APPROVED" ? "green" : s === "PENDING" ? "amber" : s ? "red" : "gray") as "green" | "amber" | "red" | "gray";

export default async function MarketplaceAdminPage() {
  const ctx = await requirePermission("marketplace.manage");
  const [st, partners, report] = await Promise.all([getSettings(ctx.companyId!), listPartners(ctx), affiliateReport(ctx)]);
  const sellers = partners.filter((p) => p.sellerStatus);
  const flagged = report.filter((r) => r.flags.length);
  return (
    <>
      <PageHeader title="Marketplace" description="Vendedores, produtores, coprodutores e afiliados: aprovação, divisão das vendas e sinais de fraude." actions={<ButtonLink href="/painel/marketplace/produtos" variant="secondary">Produtos e comissões</ButtonLink>} />
      <Card className="mb-4 space-y-3">
        <h2 className="text-lg font-semibold">Regras</h2>
        <SettingsForm st={st} />
      </Card>

      <h2 className="mb-2 text-lg font-semibold">Vendedores e produtores</h2>
      {sellers.length === 0 ? <div className="mb-6"><EmptyState title="Nenhum cadastro de vendedor" /></div> : (
        <div className="mb-6"><Table>
          <thead><tr><Th>Parceiro</Th><Th>Situação</Th><Th>Conta de recebimento</Th><Th>Participação do vendedor</Th><Th>Ação</Th></tr></thead>
          <tbody>
            {sellers.map((p) => (
              <tr key={p.id}>
                <Td><span className="font-medium">{p.tradeName}</span><div className="text-xs text-muted">{p.user.name} · {p.documentType} {maskDoc(p)} · {p._count.courses} curso(s)</div>{p.area && <div className="text-xs text-muted">{p.area}</div>}</Td>
                <Td><Badge tone={tone(p.sellerStatus)}>{PARTNER_STATUS[p.sellerStatus!]}</Badge><div className="text-xs text-muted">desde {formatDate(p.createdAt)}</div></Td>
                <Td><Badge tone={p.payoutStatus === "ACTIVE" ? "green" : "gray"}>{PAYOUT_ACCOUNT[p.payoutStatus]}</Badge></Td>
                <Td><ShareForm id={p.id} bp={p.sellerShareBp} /><div className="text-xs text-muted">padrão: {((10000 - st.platformShareBp) / 100).toLocaleString("pt-BR")}% menos afiliado</div></Td>
                <Td><PartnerStatusForm id={p.id} kind="seller" status={p.sellerStatus!} /></Td>
              </tr>
            ))}
          </tbody>
        </Table></div>
      )}

      <h2 className="mb-2 text-lg font-semibold">Afiliados</h2>
      {report.length === 0 ? <EmptyState title="Nenhum cadastro de afiliado" /> : (
        <Table>
          <thead><tr><Th>Afiliado</Th><Th>Situação</Th><Th>Cliques (90 dias)</Th><Th>Vendas</Th><Th>Alertas</Th><Th>Ação</Th></tr></thead>
          <tbody>
            {report.map(({ partner: p, clicks, visitors, paid, refunded, flags }) => (
              <tr key={p.id}>
                <Td><span className="font-medium">{p.tradeName}</span><div className="text-xs text-muted">{p.user.name} · código {p.affiliateCode}</div></Td>
                <Td><Badge tone={tone(p.affiliateStatus)}>{PARTNER_STATUS[p.affiliateStatus!]}</Badge></Td>
                <Td>{clicks}<div className="text-xs text-muted">{visitors} visitantes</div></Td>
                <Td>{paid}<div className="text-xs text-muted">{refunded} estornadas</div></Td>
                <Td className="max-w-xs text-sm">{flags.length ? flags.map((f) => <div key={f} className="text-amber-700 dark:text-amber-400">⚠ {f}</div>) : <span className="text-muted">—</span>}</Td>
                <Td><PartnerStatusForm id={p.id} kind="affiliate" status={p.affiliateStatus!} /></Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      {flagged.length > 0 && <p className="mt-2 text-xs text-muted">Alertas são indícios para análise humana; nenhuma suspensão é automática.</p>}
      <p className="mt-6 text-sm text-muted">Repasses e saldos: <Link href="/painel/repasses" className="text-brand hover:underline">Repasses</Link>.</p>
    </>
  );
}
