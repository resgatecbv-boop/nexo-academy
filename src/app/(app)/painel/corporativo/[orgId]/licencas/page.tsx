import { priceLabel } from "@/lib/price";
import Link from "next/link";
import { can } from "@/lib/rbac/context";
import { formatCurrency, formatDate } from "@/lib/format";
import { getPaymentProvider } from "@/lib/payments";
import { coursePrice } from "@/server/commerce";
import { corporateCourses, licenseBalance, listLicenses } from "@/server/corporate/licenses";
import { Alert, Badge, Card, EmptyState, Table, Td, Th } from "@/components/ui";
import { BuyLicensesForm, GrantLicensesForm } from "@/components/corporate-forms";
import { loadOrg, OrgHeader, orgWide } from "../shared";

export const metadata = { title: "Licenças" };

const ORDER: Record<string, string> = { PENDING: "aguardando pagamento", PAID: "pago", FAILED: "recusado", CANCELLED: "cancelado", EXPIRED: "expirado", REFUNDED: "reembolsado" };

export default async function LicensesPage({ params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  const { ctx, s } = await loadOrg(orgId);
  const [bal, list, courses] = await Promise.all([licenseBalance(orgId), listLicenses(ctx, orgId), corporateCourses(s.org.companyId)]);
  const paid = courses.filter((c) => (coursePrice(c) ?? 0) > 0);
  const testMode = (() => { try { return getPaymentProvider().testMode; } catch { return null; } })();
  return (
    <>
      <OrgHeader s={s} path={`/painel/corporativo/${orgId}/licencas`} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-4">
          <Card className="space-y-3">
            <h2 className="text-lg font-semibold">Saldo por curso</h2>
            {bal.length === 0 ? <EmptyState title="Sem licenças">Compre licenças em lote ou peça à escola a concessão por contrato.</EmptyState> : (
              <Table>
                <thead><tr><Th>Curso</Th><Th>Total</Th><Th>Usadas</Th><Th>Disponíveis</Th></tr></thead>
                <tbody>{bal.map((b) => <tr key={b.courseId}><Td>{b.title}</Td><Td>{b.total}</Td><Td>{b.used}</Td><Td><span className="font-semibold">{b.total - b.used}</span></Td></tr>)}</tbody>
              </Table>
            )}
          </Card>
          <Card className="space-y-3">
            <h2 className="text-lg font-semibold">Histórico</h2>
            {list.length === 0 ? <p className="text-sm text-muted">Nenhum lote ainda.</p> : (
              <Table>
                <thead><tr><Th>Data</Th><Th>Curso</Th><Th>Lote</Th><Th>Origem</Th><Th>Situação</Th></tr></thead>
                <tbody>{list.map((l) => (
                  <tr key={l.id}>
                    <Td>{formatDate(l.createdAt)}</Td>
                    <Td>{l.course.title}</Td>
                    <Td>{l.used}/{l.total}</Td>
                    <Td>{l.order ? <>Pedido nº {l.order.number} ({ORDER[l.order.status] ?? l.order.status})</> : l.note}</Td>
                    <Td>{l.revokedAt ? <Badge tone="red">Revogado</Badge> : l.expiresAt && l.expiresAt < new Date() ? <Badge tone="gray">Expirado</Badge> : <Badge tone="green">Válido{l.expiresAt ? ` até ${formatDate(l.expiresAt)}` : ""}</Badge>}</Td>
                  </tr>
                ))}</tbody>
              </Table>
            )}
          </Card>
        </div>
        <div className="space-y-4">
          {orgWide(s) && (
            <Card className="space-y-3">
              <h2 className="font-semibold">Comprar licenças em lote</h2>
              {testMode === null ? <Alert tone="error">Os pagamentos on-line ainda não estão configurados. Fale com a escola.</Alert> : testMode && <Alert>Pagamentos em ambiente de teste: nenhum valor real é cobrado.</Alert>}
              <p className="text-sm text-muted">As licenças entram no saldo quando o pagamento é confirmado. Ninguém é matriculado automaticamente na compra: a distribuição é feita pela matriz ou manualmente. Acompanhe em <Link className="underline" href="/pedidos">Meus pedidos</Link>.</p>
              {paid.length ? <BuyLicensesForm orgId={orgId} courses={paid.map((c) => ({ id: c.id, title: c.title, price: priceLabel(coursePrice(c)) }))} /> : <p className="text-sm text-muted">Nenhum curso pago publicado.</p>}
            </Card>
          )}
          {can(ctx, "corporate.admin") && (
            <Card className="space-y-3">
              <h2 className="font-semibold">Conceder por contrato (escola)</h2>
              <p className="text-sm text-muted">Para contratos fechados fora da plataforma. A concessão é registrada na auditoria.</p>
              <GrantLicensesForm orgId={orgId} courses={courses.map((c) => ({ id: c.id, title: c.title }))} />
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
