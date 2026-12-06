import Link from "next/link";
import { requirePermission } from "@/lib/auth/current";
import { can } from "@/lib/rbac/context";
import { listUsers } from "@/server/users";
import { db } from "@/lib/db";
import { formatDate, formatDateTime } from "@/lib/format";
import { Badge, ButtonLink, EmptyState, Input, PageHeader, Pagination, Select, StatusBadge, Table, Td, Th } from "@/components/ui";

export const metadata = { title: "Usuários" };

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; roleId?: string; page?: string }> }) {
  const ctx = await requirePermission("users.read");
  const sp = await searchParams;
  const [{ rows, total, page, pageSize }, roles] = await Promise.all([
    listUsers(ctx, { q: sp.q?.slice(0, 100), status: sp.status, roleId: sp.roleId, page: Number(sp.page) || 1 }),
    db.role.findMany({ where: { scope: "COMPANY", OR: [{ companyId: null }, { companyId: ctx.companyId }] }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const qs = (p: number) => `?${new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), ...(sp.status ? { status: sp.status } : {}), ...(sp.roleId ? { roleId: sp.roleId } : {}), page: String(p) })}`;

  return (
    <>
      <PageHeader title="Usuários" description="Pessoas vinculadas à empresa ativa."
        actions={can(ctx, "users.create") && <ButtonLink href="/painel/usuarios/novo">Cadastrar usuário</ButtonLink>} />
      <form className="mb-4 grid gap-2 sm:grid-cols-[1fr_180px_220px_auto]" role="search">
        <Input name="q" placeholder="Buscar por nome ou e-mail" defaultValue={sp.q} aria-label="Buscar" />
        <Select name="status" defaultValue={sp.status ?? ""} aria-label="Situação">
          <option value="">Todas as situações</option>
          <option value="ACTIVE">Ativos</option>
          <option value="PENDING">Pendentes</option>
          <option value="SUSPENDED">Suspensos</option>
        </Select>
        <Select name="roleId" defaultValue={sp.roleId ?? ""} aria-label="Cargo">
          <option value="">Todos os cargos</option>
          {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </Select>
        <button className="min-h-11 rounded-lg border border-line px-4 text-sm font-medium hover:bg-surface-2">Filtrar</button>
      </form>

      {rows.length === 0 ? <EmptyState title="Nenhum usuário encontrado" /> : (
        <Table>
          <thead><tr><Th>Nome</Th><Th>Cargo</Th><Th>Situação</Th><Th>Último acesso</Th><Th>Desde</Th></tr></thead>
          <tbody>
            {rows.map((m) => (
              <tr key={m.id} className="hover:bg-surface-2/60">
                <Td>
                  <Link href={`/painel/usuarios/${m.user.id}`} className="font-medium hover:text-brand">{m.user.name}</Link>
                  <div className="text-xs text-muted">{m.user.email}</div>
                </Td>
                <Td>{m.role.name}{m.user.platformRole && <span className="ml-2"><Badge tone="brand">{m.user.platformRole.name}</Badge></span>}</Td>
                <Td><StatusBadge status={m.status === "SUSPENDED" ? "SUSPENDED" : m.user.status} /></Td>
                <Td className="text-muted">{formatDateTime(m.user.lastLoginAt)}</Td>
                <Td className="text-muted">{formatDate(m.createdAt)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <Pagination page={page} pageSize={pageSize} total={total} href={qs} />
    </>
  );
}
