import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/rbac/context";
import { listCompanies } from "@/server/companies";
import { formatDate } from "@/lib/format";
import { SUB_STATUS } from "@/server/saas/plans";
import { ButtonLink, Input, PageHeader, StatusBadge, Table, Td, Th } from "@/components/ui";

export const metadata = { title: "Empresas" };

export default async function CompaniesPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const ctx = await requireAuth();
  if (!can(ctx, "platform.companies.manage")) redirect("/sem-permissao");
  const { q } = await searchParams;
  const companies = await listCompanies(ctx, q?.slice(0, 100));
  return (
    <>
      <PageHeader title="Empresas" description="Empresas contratantes da plataforma. Os dados de cada uma ficam isolados."
        actions={<ButtonLink href="/painel/empresas/nova">Nova empresa</ButtonLink>} />
      <form className="mb-4 flex gap-2" role="search"><Input name="q" defaultValue={q} placeholder="Buscar empresa" aria-label="Buscar" /><button className="min-h-11 rounded-lg border border-line px-4 text-sm hover:bg-surface-2">Buscar</button></form>
      <Table>
        <thead><tr><Th>Empresa</Th><Th>Identificador</Th><Th>Usuários</Th><Th>Plano</Th><Th>Situação</Th><Th>Desde</Th></tr></thead>
        <tbody>
          {companies.map((c) => (
            <tr key={c.id} className="hover:bg-surface-2/60">
              <Td><Link href={`/painel/empresas/${c.id}`} className="font-medium hover:text-brand">{c.name}</Link>{c.customDomain && <div className="text-xs text-muted">{c.customDomain}</div>}</Td>
              <Td className="font-mono text-xs">{c.slug}</Td>
              <Td>{c._count.memberships}</Td>
              <Td>{c.subscription ? <>{c.subscription.plan.name}<div className="text-xs text-muted">{SUB_STATUS[c.subscription.status]}</div></> : <span className="text-muted">Uso interno</span>}</Td>
              <Td><StatusBadge status={c.status} /></Td>
              <Td className="text-muted">{formatDate(c.createdAt)}</Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </>
  );
}
