import { COMPLIANCE, orgCompliance, type ComplianceCode } from "@/server/corporate/compliance";
import { formatDate } from "@/lib/format";
import { ButtonLink, Card, EmptyState, Table, Td, Th } from "@/components/ui";
import { ComplianceBadge } from "@/components/corporate-ui";
import { loadOrg, OrgHeader } from "../shared";

export const metadata = { title: "Relatórios" };

const CODES = Object.keys(COMPLIANCE) as ComplianceCode[];
type Agg = { key: string; label: string; n: Record<ComplianceCode, number>; total: number };

function aggregate<T>(items: T[], key: (i: T) => [string, string], status: (i: T) => ComplianceCode) {
  const m = new Map<string, Agg>();
  for (const i of items) {
    const [k, label] = key(i);
    const a = m.get(k) ?? { key: k, label, n: Object.fromEntries(CODES.map((c) => [c, 0])) as Record<ComplianceCode, number>, total: 0 };
    a.n[status(i)]++; a.total++; m.set(k, a);
  }
  return [...m.values()].sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
}

function AggTable({ title, rows }: { title: string; rows: Agg[] }) {
  return (
    <Card className="space-y-3">
      <h2 className="text-lg font-semibold">{title}</h2>
      {rows.length === 0 ? <p className="text-sm text-muted">Sem dados.</p> : (
        <Table>
          <thead><tr><Th>{title.replace("Por ", "")}</Th><Th>Conformidade</Th>{CODES.map((c) => <Th key={c}>{COMPLIANCE[c]}</Th>)}</tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.key}><Td>{r.label}</Td><Td><span className="font-semibold">{Math.round(((r.n.EM_DIA + r.n.PROXIMO) / r.total) * 100)}%</span></Td>{CODES.map((c) => <Td key={c}>{r.n[c] || "—"}</Td>)}</tr>
          ))}</tbody>
        </Table>
      )}
    </Card>
  );
}

export default async function ReportsPage({ params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  const { ctx, s } = await loadOrg(orgId);
  const c = await orgCompliance(ctx, orgId);
  const items = c.rows.flatMap((r) => r.items.map((i) => ({ ...i, emp: r.employee })));
  const byTraining = aggregate(items, (i) => [i.courseId, i.title], (i) => i.status);
  const byUnit = aggregate(items, (i) => [i.emp.unitId ?? "-", i.emp.unit?.name ?? "Sem unidade"], (i) => i.status);
  const byRole = aggregate(items, (i) => [i.emp.jobRoleId ?? "-", i.emp.jobRole?.name ?? "Sem função"], (i) => i.status);
  const upcoming = items.filter((i) => i.expiresAt && i.daysLeft !== null && i.daysLeft <= 90).sort((a, b) => a.expiresAt!.getTime() - b.expiresAt!.getTime());
  const csv = `/api/corporativo/${orgId}/relatorio`;
  return (
    <>
      <OrgHeader s={s} path={`/painel/corporativo/${orgId}/relatorios`} />
      <div className="mb-4 flex flex-wrap gap-2">
        <ButtonLink href={csv} prefetch={false}>Exportar tudo (CSV)</ButtonLink>
        <ButtonLink href={`${csv}?status=VENCIDO`} variant="secondary" prefetch={false}>Só vencidos</ButtonLink>
        <ButtonLink href={`${csv}?status=NAO_REALIZADO`} variant="secondary" prefetch={false}>Só não realizados</ButtonLink>
        <ButtonLink href={`${csv}?status=PROXIMO`} variant="secondary" prefetch={false}>Próximos do vencimento</ButtonLink>
      </div>
      {items.length === 0 ? <EmptyState title="Sem dados para relatório">Cadastre colaboradores com função e monte a matriz.</EmptyState> : (
        <div className="space-y-4">
          <Card className="space-y-3">
            <h2 className="text-lg font-semibold">Vencimentos nos próximos 90 dias e vencidos</h2>
            {upcoming.length === 0 ? <p className="text-sm text-muted">Nenhum vencimento próximo.</p> : (
              <Table>
                <thead><tr><Th>Vence em</Th><Th>Colaborador</Th><Th>Treinamento</Th><Th>Situação</Th></tr></thead>
                <tbody>{upcoming.map((i) => <tr key={`${i.emp.id}-${i.requirementId}`}><Td>{formatDate(i.expiresAt)}</Td><Td>{i.emp.user.name}</Td><Td>{i.title}</Td><Td><ComplianceBadge status={i.status} /></Td></tr>)}</tbody>
              </Table>
            )}
          </Card>
          <AggTable title="Por treinamento" rows={byTraining} />
          <AggTable title="Por unidade" rows={byUnit} />
          <AggTable title="Por função" rows={byRole} />
        </div>
      )}
    </>
  );
}
