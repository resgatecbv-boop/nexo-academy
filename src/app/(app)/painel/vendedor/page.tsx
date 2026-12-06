import { requirePermission } from "@/lib/auth/current";
import { formatCurrency } from "@/lib/format";
import { getSettings, maskDoc, myPartner, PARTNER_STATUS } from "@/server/marketplace/partners";
import { partnerStatement, sellerDashboard } from "@/server/marketplace/payouts";
import { Alert, Badge, Card, PageHeader, Table, Td, Th } from "@/components/ui";
import { PartnerForm } from "@/components/marketplace-forms";
import { BalanceAndPayouts, Stat } from "@/components/partner-statement";

export const metadata = { title: "Painel do vendedor" };

export default async function SellerPage() {
  const ctx = await requirePermission("marketplace.sell");
  const st = await getSettings(ctx.companyId!);
  const p = await myPartner(ctx);
  if (!p?.sellerStatus) {
    return (
      <>
        <PageHeader title="Vender na plataforma" description="Cadastre-se como vendedor ou produtor para comercializar seus cursos e mentorias e receber sua parte de cada venda." />
        {!st.sellersEnabled ? <Alert>A venda por parceiros ainda não está habilitada nesta escola.</Alert> : (
          <Card className="max-w-2xl space-y-3">
            <p className="text-sm text-muted">Regras atuais: a plataforma fica com {(st.platformShareBp / 100).toLocaleString("pt-BR")}% de cada venda e o valor fica em garantia por {st.releaseDays} dias antes de poder ser repassado.</p>
            <PartnerForm kind="seller" p={p} />
          </Card>
        )}
      </>
    );
  }
  const [dash, s] = await Promise.all([sellerDashboard(ctx), partnerStatement(ctx)]);
  const approved = p.sellerStatus === "APPROVED";
  return (
    <>
      <PageHeader title="Painel do vendedor" description={`${p.tradeName} · ${p.documentType} ${maskDoc(p)}`} actions={<span className="self-center"><Badge tone={approved ? "green" : p.sellerStatus === "PENDING" ? "amber" : "red"}>{PARTNER_STATUS[p.sellerStatus]}</Badge></span>} />
      {p.sellerStatus === "PENDING" && <div className="mb-4"><Alert>Seu cadastro está em análise. Você recebe a resposta por e-mail.</Alert></div>}
      {(p.sellerStatus === "SUSPENDED" || p.sellerStatus === "REJECTED") && <div className="mb-4"><Alert tone="error">{PARTNER_STATUS[p.sellerStatus]}{p.statusNote ? `: ${p.statusNote}` : ""}</Alert></div>}
      {dash && (
        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Cursos" value={`${dash.courses.length}`} hint={`${dash.published} publicados`} />
          <Stat label="Alunos matriculados" value={`${dash.students}`} />
          <Stat label="Vendas" value={`${dash.sales}`} hint={`${dash.refunds} estornos`} />
          <Stat label="Faturamento bruto" value={formatCurrency(dash.gross)} hint={`sua parte: ${formatCurrency(dash.net)}`} />
        </div>
      )}
      {dash && dash.products.length > 0 && (
        <Card className="mb-4 space-y-2">
          <h2 className="text-lg font-semibold">Desempenho por produto</h2>
          <Table>
            <thead><tr><Th>Produto</Th><Th>Vendas</Th><Th>Bruto</Th><Th>Sua parte</Th></tr></thead>
            <tbody>{dash.products.map((r) => <tr key={r.title}><Td>{r.title}</Td><Td>{r.sales}</Td><Td>{formatCurrency(r.gross)}</Td><Td>{formatCurrency(r.net)}</Td></tr>)}</tbody>
          </Table>
        </Card>
      )}
      {dash && dash.courses.length === 0 && <div className="mb-4"><Alert>Nenhum curso está vinculado a você ainda. A administração vincula os produtos ao seu cadastro de vendedor.</Alert></div>}
      {s && <BalanceAndPayouts s={s} releaseDays={st.releaseDays} approved={approved} />}
      <Card className="mt-4">
        <details><summary className="cursor-pointer font-semibold">Dados do cadastro</summary><div className="mt-3 max-w-2xl"><PartnerForm kind="seller" p={p} /></div></details>
      </Card>
    </>
  );
}
