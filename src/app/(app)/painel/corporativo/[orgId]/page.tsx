import Link from "next/link";
import { formatDate } from "@/lib/format";
import { COMPLIANCE, orgCompliance } from "@/server/corporate/compliance";
import { orgStructure } from "@/server/corporate/orgs";
import { licenseBalance } from "@/server/corporate/licenses";
import { Alert, ButtonLink, Card, EmptyState, Input, Select, Table, Td, Th } from "@/components/ui";
import { ComplianceBadge } from "@/components/corporate-ui";
import { Stat } from "@/components/partner-statement";
import { loadOrg, OrgHeader } from "./shared";

export const metadata = { title: "Conformidade" };

type SP = { unitId?: string; departmentId?: string; jobRoleId?: string; status?: string; q?: string };

export default async function OrgOverview({ params, searchParams }: { params: Promise<{ orgId: string }>; searchParams: Promise<SP> }) {
  const { orgId } = await params;
  const f = await searchParams;
  const { ctx, s } = await loadOrg(orgId);
  const [c, st, bal] = await Promise.all([orgCompliance(ctx, orgId, f), orgStructure(orgId), licenseBalance(orgId)]);
  const base = `/painel/corporativo/${orgId}`;
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]).toString();
  const noMatrix = st.jobRoles.every((j) => j.requirements.length === 0);
  const freeLicenses = bal.reduce((t, b) => t + b.total - b.used, 0);
  return (
    <>
      <OrgHeader s={s} path={base} />
      {noMatrix && <div className="mb-4"><Alert>Nenhuma função tem treinamentos obrigatórios ainda. Monte a matriz em <Link className="underline" href={`${base}/estrutura`}>Funções e matriz</Link>.</Alert></div>}
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Conformidade" value={c.percent === null ? "—" : `${c.percent}%`} hint="em dia + próximos do vencimento" />
        <Stat label="Colaboradores" value={`${c.employees}`} hint="ativos no filtro" />
        <Stat label="Vencidos" value={`${c.count.VENCIDO}`} />
        <Stat label="Não realizados" value={`${c.count.NAO_REALIZADO}`} hint={`${c.count.EM_ANDAMENTO + c.count.AGUARDANDO_PRATICA} em andamento`} />
        <Stat label="Licenças livres" value={`${freeLicenses}`} />
      </div>
      <Card className="mb-4">
        <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" method="get">
          <label className="text-sm"><span className="sr-only">Buscar</span><Input name="q" defaultValue={f.q} placeholder="Nome do colaborador" /></label>
          <label className="text-sm"><span className="sr-only">Unidade</span><Select name="unitId" defaultValue={f.unitId ?? ""}><option value="">Todas as unidades</option>{st.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></label>
          <label className="text-sm"><span className="sr-only">Setor</span><Select name="departmentId" defaultValue={f.departmentId ?? ""}><option value="">Todos os setores</option>{st.departments.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></label>
          <label className="text-sm"><span className="sr-only">Função</span><Select name="jobRoleId" defaultValue={f.jobRoleId ?? ""}><option value="">Todas as funções</option>{st.jobRoles.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></label>
          <label className="text-sm"><span className="sr-only">Situação</span><Select name="status" defaultValue={f.status ?? ""}><option value="">Todas as situações</option>{Object.entries(COMPLIANCE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></label>
          <div className="flex gap-2"><button className="rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white">Filtrar</button><ButtonLink variant="secondary" href={`/api/corporativo/${orgId}/relatorio${qs ? `?${qs}` : ""}`} prefetch={false}>CSV</ButtonLink></div>
        </form>
      </Card>
      {c.rows.length === 0 ? <EmptyState title="Nenhum colaborador encontrado">Cadastre colaboradores na aba Colaboradores.</EmptyState> : (
        <Table>
          <thead><tr><Th>Colaborador</Th><Th>Função</Th><Th>Treinamento</Th><Th>Situação</Th><Th>Realizado</Th><Th>Vence em</Th></tr></thead>
          <tbody>
            {c.rows.flatMap((r) => (r.items.length ? r.items : [null]).map((i, idx) => (
              <tr key={`${r.employee.id}-${i?.requirementId ?? "none"}`}>
                <Td>{idx === 0 ? <Link className="font-medium hover:underline" href={`${base}/colaboradores/${r.employee.id}`}>{r.employee.user.name}</Link> : null}{idx === 0 && r.employee.unit && <span className="block text-xs text-muted">{r.employee.unit.name}{r.employee.department ? ` · ${r.employee.department.name}` : ""}</span>}</Td>
                <Td>{idx === 0 ? (r.employee.jobRole?.name ?? <span className="text-muted">sem função</span>) : null}</Td>
                <Td>{i ? <>{i.title}{i.normRef && <span className="block text-xs text-muted">{i.normRef}</span>}</> : <span className="text-muted">Nenhum treinamento exigido</span>}</Td>
                <Td>{i && <ComplianceBadge status={i.status} />}</Td>
                <Td>{i?.realizedAt ? formatDate(i.realizedAt) : "—"}</Td>
                <Td>{i?.expiresAt ? <>{formatDate(i.expiresAt)}{i.daysLeft !== null && i.daysLeft >= 0 && <span className="block text-xs text-muted">{i.daysLeft} dia(s)</span>}</> : "—"}</Td>
              </tr>
            )))}
          </tbody>
        </Table>
      )}
    </>
  );
}
