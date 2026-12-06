import Link from "next/link";
import { requirePermission } from "@/lib/auth/current";
import { can } from "@/lib/rbac/context";
import { listRoles } from "@/server/roles";
import { Badge, ButtonLink, PageHeader, Table, Td, Th } from "@/components/ui";

export const metadata = { title: "Cargos e permissões" };

export default async function RolesPage() {
  const ctx = await requirePermission("roles.read");
  const roles = await listRoles(ctx);
  return (
    <>
      <PageHeader title="Cargos e permissões" description="Os 16 perfis padrão valem para todas as empresas. Crie cargos personalizados para necessidades específicas."
        actions={can(ctx, "roles.manage") && <ButtonLink href="/painel/cargos/novo">Novo cargo</ButtonLink>} />
      <Table>
        <thead><tr><Th>Cargo</Th><Th>Tipo</Th><Th>Permissões</Th><Th>Usuários nesta empresa</Th></tr></thead>
        <tbody>
          {roles.map((r) => (
            <tr key={r.id} className="hover:bg-surface-2/60">
              <Td><Link href={`/painel/cargos/${r.id}`} className="font-medium hover:text-brand">{r.name}</Link>
                {r.description && <div className="max-w-md text-xs text-muted">{r.description}</div>}</Td>
              <Td>{r.scope === "PLATFORM" ? <Badge tone="brand">Plataforma</Badge> : r.isSystem ? <Badge>Padrão</Badge> : <Badge tone="green">Personalizado</Badge>}</Td>
              <Td>{r.permissions.length}</Td>
              <Td>{r.scope === "PLATFORM" ? r._count.platformUsers : r._count.memberships}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </>
  );
}
