import { notFound } from "next/navigation";
import { AppError } from "@/lib/errors";
import { formatDate } from "@/lib/format";
import { getEmployee } from "@/server/corporate/employees";
import { complianceRows } from "@/server/corporate/compliance";
import { orgStructure } from "@/server/corporate/orgs";
import { licenseBalance } from "@/server/corporate/licenses";
import { Badge, Card, EmptyState, Table, Td, Th } from "@/components/ui";
import { ComplianceBadge } from "@/components/corporate-ui";
import { AssignLicenseForm, EmployeeForm, EmployeeStatusButton } from "@/components/corporate-forms";
import { loadOrg, OrgHeader } from "../../shared";

export const metadata = { title: "Colaborador" };

const ENR: Record<string, string> = { ACTIVE: "Em andamento", COMPLETED: "Concluído", CANCELLED: "Cancelado", EXPIRED: "Expirado" };

export default async function EmployeePage({ params }: { params: Promise<{ orgId: string; employeeId: string }> }) {
  const { orgId, employeeId } = await params;
  const { ctx, s } = await loadOrg(orgId);
  let data: Awaited<ReturnType<typeof getEmployee>>;
  try { data = await getEmployee(ctx, orgId, employeeId); } catch (err) { if (err instanceof AppError) notFound(); throw err; }
  const { e, enrollments } = data;
  const [[row], st, bal] = await Promise.all([complianceRows([e.id]), orgStructure(orgId), licenseBalance(orgId)]);
  const opts = {
    units: st.units.filter((u) => !s.unitId || u.id === s.unitId),
    departments: st.departments.filter((d) => !s.departmentId || d.id === s.departmentId),
    jobRoles: st.jobRoles,
  };
  const active = e.status === "ACTIVE";
  return (
    <>
      <OrgHeader s={s} path={`/painel/corporativo/${orgId}/colaboradores`} />
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">{e.user.name}</h2>
          <p className="text-sm text-muted">{e.user.email}{e.registration ? ` · matrícula ${e.registration}` : ""} · {e.jobRole?.name ?? "sem função"}</p>
        </div>
        <div className="flex items-center gap-2">
          {!active && <Badge tone="gray">Desligado</Badge>}
          <EmployeeStatusButton orgId={orgId} employeeId={e.id} active={active} />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-4">
          <Card className="space-y-3">
            <h3 className="font-semibold">Treinamentos exigidos pela função</h3>
            {!row?.items.length ? <p className="text-sm text-muted">{e.jobRoleId ? "A função não tem treinamentos na matriz." : "Defina a função para conferir a matriz."}</p> : (
              <Table>
                <thead><tr><Th>Treinamento</Th><Th>Situação</Th><Th>Realizado</Th><Th>Vence em</Th><Th>Certificado</Th></tr></thead>
                <tbody>{row.items.map((i) => (
                  <tr key={i.requirementId}>
                    <Td>{i.title}{i.normRef && <span className="block text-xs text-muted">{i.normRef}</span>}</Td>
                    <Td><ComplianceBadge status={i.status} /></Td>
                    <Td>{formatDate(i.realizedAt) || "—"}</Td>
                    <Td>{formatDate(i.expiresAt) || "—"}</Td>
                    <Td>{i.certificateCode ? <a className="text-brand hover:underline" href={`/validar/${i.certificateCode}`} target="_blank" rel="noreferrer">{i.certificateCode}</a> : "—"}</Td>
                  </tr>
                ))}</tbody>
              </Table>
            )}
          </Card>
          <Card className="space-y-3">
            <h3 className="font-semibold">Matrículas com licenças da empresa</h3>
            {enrollments.length === 0 ? <EmptyState title="Nenhuma matrícula por licença" /> : (
              <Table>
                <thead><tr><Th>Curso</Th><Th>Situação</Th><Th>Progresso</Th><Th>Desde</Th></tr></thead>
                <tbody>{enrollments.map((x) => <tr key={x.id}><Td>{x.course.title}{x.edition > 1 ? ` (${x.edition}ª edição)` : ""}</Td><Td>{ENR[x.status] ?? x.status}</Td><Td>{x.progressPercent}%</Td><Td>{formatDate(x.enrolledAt)}</Td></tr>)}</tbody>
              </Table>
            )}
          </Card>
        </div>
        <div className="space-y-4">
          {active && (
            <Card className="space-y-3">
              <h3 className="font-semibold">Lotação e função</h3>
              <p className="text-sm text-muted">Ao mudar a função, a nova matriz é conferida e os treinamentos pendentes são liberados com as licenças disponíveis.</p>
              <EmployeeForm orgId={orgId} st={opts} employee={e} />
            </Card>
          )}
          {active && (
            <Card className="space-y-3">
              <h3 className="font-semibold">Distribuir licença avulsa</h3>
              <AssignLicenseForm orgId={orgId} employeeId={e.id} courses={bal.map((b) => ({ id: b.courseId, title: b.title, free: b.total - b.used }))} />
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
