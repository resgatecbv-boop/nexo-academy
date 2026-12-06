import Link from "next/link";
import { requirePermission } from "@/lib/auth/current";
import { formatCnpj } from "@/lib/format";
import { db } from "@/lib/db";
import { Badge, Card, EmptyState, PageHeader, Table, Td, Th } from "@/components/ui";
import { OrgForm, OrgStatusButton } from "@/components/corporate-forms";

export const metadata = { title: "Empresas clientes" };

export default async function ClientOrgsPage() {
  const ctx = await requirePermission("corporate.admin");
  const orgs = await db.clientOrg.findMany({
    where: { companyId: ctx.companyId! }, orderBy: { name: "asc" },
    include: { _count: { select: { employees: { where: { status: "ACTIVE" } }, managers: true } }, licenses: { where: { revokedAt: null }, select: { total: true, used: true } } },
  });
  return (
    <>
      <PageHeader title="Empresas clientes" description="Empresas que contratam treinamentos da escola para os próprios colaboradores." />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_420px]">
        {orgs.length === 0 ? <EmptyState title="Nenhuma empresa cliente">Cadastre a primeira ao lado. Depois indique os responsáveis, as funções e a matriz.</EmptyState> : (
          <Table>
            <thead><tr><Th>Empresa</Th><Th>Colaboradores</Th><Th>Responsáveis</Th><Th>Licenças livres</Th><Th>Situação</Th></tr></thead>
            <tbody>{orgs.map((o) => (
              <tr key={o.id}>
                <Td><Link className="font-medium hover:underline" href={`/painel/corporativo/${o.id}`}>{o.name}</Link>{o.cnpj && <span className="block text-xs text-muted">{formatCnpj(o.cnpj)}</span>}</Td>
                <Td>{o._count.employees}</Td>
                <Td>{o._count.managers}</Td>
                <Td>{o.licenses.reduce((t, l) => t + l.total - l.used, 0)}</Td>
                <Td><div className="flex flex-wrap items-center gap-2"><Badge tone={o.status === "ACTIVE" ? "green" : "gray"}>{o.status === "ACTIVE" ? "Ativa" : "Inativa"}</Badge><OrgStatusButton orgId={o.id} active={o.status === "ACTIVE"} /></div></Td>
              </tr>
            ))}</tbody>
          </Table>
        )}
        <Card className="space-y-3">
          <h2 className="text-lg font-semibold">Nova empresa cliente</h2>
          <OrgForm org={null} admin />
        </Card>
      </div>
    </>
  );
}
