import { orgStructure } from "@/server/corporate/orgs";
import { corporateCourses } from "@/server/corporate/licenses";
import { Badge, Card, EmptyState, Table, Td, Th } from "@/components/ui";
import { ApplyMatrixButton, DepartmentForm, JobRoleForm, RemoveButton, RequirementForm, UnitForm } from "@/components/corporate-forms";
import { loadOrg, OrgHeader, orgWide } from "../shared";

export const metadata = { title: "Funções e matriz" };

const hours = (m: number | null) => (m ? `${Math.round(m / 60)} h` : null);

export default async function StructurePage({ params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  const { s } = await loadOrg(orgId);
  const [st, courses] = await Promise.all([orgStructure(orgId), corporateCourses(s.org.companyId)]);
  const wide = orgWide(s);
  const copts = courses.map((c) => ({ id: c.id, title: c.title }));
  return (
    <>
      <OrgHeader s={s} path={`/painel/corporativo/${orgId}/estrutura`} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-3xl text-sm text-muted">Cada função define os treinamentos obrigatórios, a periodicidade e a referência normativa informada pela empresa. A periodicidade da matriz prevalece sobre a validade do certificado.</p>
        {wide && <ApplyMatrixButton orgId={orgId} />}
      </div>
      <div className="space-y-4">
        {st.jobRoles.length === 0 && <EmptyState title="Nenhuma função cadastrada">{wide ? "Cadastre as funções abaixo e depois inclua os treinamentos obrigatórios de cada uma." : "Peça ao responsável geral da empresa para cadastrar as funções."}</EmptyState>}
        {st.jobRoles.map((j) => (
          <Card key={j.id} className="space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold">{j.name}</h2>
                <p className="text-sm text-muted">{j._count.employees} colaborador(es){j.risks ? ` · Riscos: ${j.risks}` : ""}</p>
              </div>
              {wide && <RemoveButton action="structure" fields={{ orgId, kind: "jobRole", id: j.id }} message={`Remover a função ${j.name}? Os colaboradores ficam sem função e a matriz dela é apagada.`} label="Remover função" />}
            </div>
            {j.requirements.length === 0 ? <p className="text-sm text-muted">Nenhum treinamento obrigatório.</p> : (
              <Table>
                <thead><tr><Th>Treinamento</Th><Th>Referência</Th><Th>Periodicidade</Th><Th>Reciclagem</Th>{wide && <Th><span className="sr-only">Ações</span></Th>}</tr></thead>
                <tbody>{j.requirements.map((r) => (
                  <tr key={r.id}>
                    <Td>{r.course.title}<span className="mt-1 flex flex-wrap gap-1">{hours(r.course.workloadMinutes) && <Badge>{hours(r.course.workloadMinutes)}</Badge>}{r.course.requiresPractical && <Badge tone="amber">Exige prática</Badge>}</span></Td>
                    <Td>{r.normRef ?? "—"}</Td>
                    <Td>{r.validityMonths ? `${r.validityMonths} meses` : r.course.certificateValidityMonths ? `${r.course.certificateValidityMonths} meses (certificado)` : "Sem vencimento"}</Td>
                    <Td>{r.recycleCourse?.title ?? "Refazer o curso"}</Td>
                    {wide && <Td><RemoveButton action="requirement" fields={{ orgId, id: r.id }} message="Remover este treinamento da matriz?" /></Td>}
                  </tr>
                ))}</tbody>
              </Table>
            )}
            {wide && (
              <details className="rounded-xl border border-line p-3">
                <summary className="cursor-pointer text-sm font-medium">Incluir treinamento ou editar função</summary>
                <div className="mt-3 space-y-6">
                  {copts.length ? <RequirementForm orgId={orgId} jobRoleId={j.id} courses={copts} /> : <p className="text-sm text-muted">Nenhum curso publicado na escola.</p>}
                  <JobRoleForm orgId={orgId} role={j} />
                </div>
              </details>
            )}
          </Card>
        ))}
        {wide && (
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="space-y-3"><h2 className="font-semibold">Nova função</h2><JobRoleForm orgId={orgId} /></Card>
            <Card className="space-y-3">
              <h2 className="font-semibold">Unidades</h2>
              <ul className="divide-y divide-line text-sm">{st.units.map((u) => <li key={u.id} className="flex items-center justify-between gap-2 py-2"><span>{u.name}{u.city ? ` · ${u.city}/${u.state ?? ""}` : ""} <span className="text-muted">({u._count.employees})</span></span><RemoveButton action="structure" fields={{ orgId, kind: "unit", id: u.id }} message={`Remover a unidade ${u.name}?`} /></li>)}</ul>
              <UnitForm orgId={orgId} />
            </Card>
            <Card className="space-y-3">
              <h2 className="font-semibold">Setores</h2>
              <ul className="divide-y divide-line text-sm">{st.departments.map((d) => <li key={d.id} className="flex items-center justify-between gap-2 py-2"><span>{d.name}{d.unit ? ` · ${d.unit.name}` : ""} <span className="text-muted">({d._count.employees})</span></span><RemoveButton action="structure" fields={{ orgId, kind: "department", id: d.id }} message={`Remover o setor ${d.name}?`} /></li>)}</ul>
              <DepartmentForm orgId={orgId} units={st.units} />
            </Card>
          </div>
        )}
      </div>
    </>
  );
}
