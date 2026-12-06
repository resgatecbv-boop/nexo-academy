import { listManagers, orgStructure } from "@/server/corporate/orgs";
import { Card, Table, Td, Th } from "@/components/ui";
import { ManagerForm, OrgForm, RemoveButton } from "@/components/corporate-forms";
import { loadOrg, OrgHeader, orgWide } from "../shared";

export const metadata = { title: "Responsáveis" };

export default async function ManagersPage({ params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  const { ctx, s } = await loadOrg(orgId);
  const [list, st] = await Promise.all([listManagers(ctx, orgId), orgStructure(orgId)]);
  const wide = orgWide(s);
  return (
    <>
      <OrgHeader s={s} path={`/painel/corporativo/${orgId}/responsaveis`} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-4">
          <Card className="space-y-3">
            <h2 className="text-lg font-semibold">Responsáveis pela empresa</h2>
            <p className="text-sm text-muted">Acompanham colaboradores e treinamentos e recebem os avisos de vencimento. Quem tem limite de unidade ou setor vê só os colaboradores dela.</p>
            {list.length === 0 ? <p className="text-sm text-muted">Nenhum responsável ainda.</p> : (
              <Table>
                <thead><tr><Th>Nome</Th><Th>Escopo</Th>{wide && <Th><span className="sr-only">Ações</span></Th>}</tr></thead>
                <tbody>{list.map((m) => (
                  <tr key={m.id}>
                    <Td>{m.user.name}<span className="block text-xs text-muted">{m.user.email}</span></Td>
                    <Td>{[m.unit?.name, m.department?.name].filter(Boolean).join(" · ") || "Toda a empresa"}</Td>
                    {wide && <Td>{m.userId !== ctx.userId || s.admin ? <RemoveButton action="manager" fields={{ orgId, id: m.id }} message={`Remover o acesso de ${m.user.name} a esta empresa?`} /> : null}</Td>}
                  </tr>
                ))}</tbody>
              </Table>
            )}
          </Card>
          {wide && (
            <Card className="space-y-3">
              <h2 className="text-lg font-semibold">Dados e avisos de vencimento</h2>
              <p className="text-sm text-muted">Os avisos vão por e-mail ao colaborador e aos responsáveis, uma vez em cada marco.</p>
              <OrgForm org={s.org} admin={s.admin} />
            </Card>
          )}
        </div>
        {wide && (
          <Card className="space-y-3">
            <h2 className="font-semibold">Adicionar responsável</h2>
            <ManagerForm orgId={orgId} st={st} />
          </Card>
        )}
      </div>
    </>
  );
}
