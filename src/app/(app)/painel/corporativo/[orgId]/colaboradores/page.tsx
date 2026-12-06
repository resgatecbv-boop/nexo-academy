import Link from "next/link";
import { listEmployees } from "@/server/corporate/employees";
import { orgStructure } from "@/server/corporate/orgs";
import { Badge, Card, EmptyState, Input, Table, Td, Th } from "@/components/ui";
import { EmployeeForm, ImportForm } from "@/components/corporate-forms";
import { loadOrg, OrgHeader } from "../shared";

export const metadata = { title: "Colaboradores" };

export default async function EmployeesPage({ params, searchParams }: { params: Promise<{ orgId: string }>; searchParams: Promise<{ q?: string; inativos?: string }> }) {
  const { orgId } = await params;
  const sp = await searchParams;
  const { ctx, s } = await loadOrg(orgId);
  const [list, st] = await Promise.all([listEmployees(ctx, orgId, { q: sp.q, status: sp.inativos ? "INACTIVE" : "ACTIVE" }), orgStructure(orgId)]);
  const base = `/painel/corporativo/${orgId}`;
  // Responsável limitado só enxerga a própria unidade/setor nos campos.
  const opts = {
    units: st.units.filter((u) => !s.unitId || u.id === s.unitId),
    departments: st.departments.filter((d) => !s.departmentId || d.id === s.departmentId),
    jobRoles: st.jobRoles,
  };
  return (
    <>
      <OrgHeader s={s} path={`${base}/colaboradores`} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-3">
          <form method="get" className="flex flex-wrap items-center gap-2">
            <label className="min-w-0 flex-1"><span className="sr-only">Buscar</span><Input name="q" defaultValue={sp.q} placeholder="Nome, e-mail ou matrícula" /></label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="inativos" value="1" defaultChecked={!!sp.inativos} className="size-4 accent-[var(--brand)]" /> Desligados</label>
            <button className="rounded-xl border border-line px-4 py-2 text-sm font-semibold">Buscar</button>
          </form>
          {list.length === 0 ? <EmptyState title={sp.inativos ? "Nenhum colaborador desligado" : "Nenhum colaborador cadastrado"}>Cadastre um a um ou importe uma planilha.</EmptyState> : (
            <Table>
              <thead><tr><Th>Nome</Th><Th>Matrícula</Th><Th>Unidade / setor</Th><Th>Função</Th><Th>Acesso</Th></tr></thead>
              <tbody>
                {list.map((e) => (
                  <tr key={e.id}>
                    <Td><Link href={`${base}/colaboradores/${e.id}`} className="font-medium hover:underline">{e.user.name}</Link><span className="block text-xs text-muted">{e.user.email}</span></Td>
                    <Td>{e.registration ?? "—"}</Td>
                    <Td>{[e.unit?.name, e.department?.name].filter(Boolean).join(" · ") || "—"}</Td>
                    <Td>{e.jobRole?.name ?? <span className="text-muted">sem função</span>}</Td>
                    <Td>{e.user.status === "PENDING" ? <Badge tone="amber">Convite enviado</Badge> : e.user.status === "ACTIVE" ? <Badge tone="green">Ativo</Badge> : <Badge tone="gray">Bloqueado</Badge>}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          <p className="text-xs text-muted">{list.length} colaborador(es).</p>
        </div>
        <div className="space-y-4">
          <Card className="space-y-3">
            <h2 className="text-lg font-semibold">Cadastrar colaborador</h2>
            <p className="text-sm text-muted">A pessoa recebe um convite por e-mail. Ao escolher a função, a plataforma confere a matriz e matricula nos treinamentos pendentes usando as licenças da empresa.</p>
            <EmployeeForm orgId={orgId} st={opts} />
          </Card>
          <Card className="space-y-3">
            <h2 className="text-lg font-semibold">Importar planilha</h2>
            <ImportForm orgId={orgId} />
          </Card>
        </div>
      </div>
    </>
  );
}
