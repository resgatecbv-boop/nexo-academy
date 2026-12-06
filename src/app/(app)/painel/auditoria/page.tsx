import { requirePermission } from "@/lib/auth/current";
import { can } from "@/lib/rbac/context";
import { listAudit } from "@/server/audit-query";
import { AUDIT_LABELS } from "@/lib/audit";
import { formatDateTime } from "@/lib/format";
import { EmptyState, Input, PageHeader, Pagination, Select, Table, Td, Th } from "@/components/ui";

export const metadata = { title: "Auditoria" };

const GROUPS: Record<string, string> = { "auth.": "Autenticação", "user.": "Usuários", "role.": "Cargos", "company.": "Empresas", "branding.": "Identidade visual" };

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ action?: string; q?: string; page?: string; scope?: string }> }) {
  const ctx = await requirePermission("audit.read");
  const sp = await searchParams;
  const { rows, total, page, pageSize, all } = await listAudit(ctx, {
    action: sp.action && sp.action in GROUPS ? sp.action : undefined, q: sp.q?.slice(0, 100), page: Number(sp.page) || 1, scope: sp.scope === "all" ? "all" : "company",
  });
  const qs = (p: number) => `?${new URLSearchParams({ ...(sp.action ? { action: sp.action } : {}), ...(sp.q ? { q: sp.q } : {}), ...(sp.scope ? { scope: sp.scope } : {}), page: String(p) })}`;
  return (
    <>
      <PageHeader title="Auditoria" description="Registro imutável das ações relevantes: acessos, alterações de cadastro, cargos e configurações." />
      <form className="mb-4 grid gap-2 sm:grid-cols-[1fr_200px_200px_auto]" role="search">
        <Input name="q" defaultValue={sp.q} placeholder="Autor (nome ou e-mail)" aria-label="Autor" />
        <Select name="action" defaultValue={sp.action ?? ""} aria-label="Tipo"><option value="">Todos os tipos</option>{Object.entries(GROUPS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
        {can(ctx, "platform.companies.manage") ? (
          <Select name="scope" defaultValue={sp.scope ?? "company"} aria-label="Abrangência"><option value="company">Empresa ativa</option><option value="all">Toda a plataforma</option></Select>
        ) : <span />}
        <button className="min-h-11 rounded-lg border border-line px-4 text-sm hover:bg-surface-2">Filtrar</button>
      </form>
      {rows.length === 0 ? <EmptyState title="Nenhum evento encontrado" /> : (
        <Table>
          <thead><tr><Th>Data e hora</Th><Th>Evento</Th><Th>Autor</Th>{all && <Th>Empresa</Th>}<Th>IP</Th></tr></thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id}>
                <Td className="whitespace-nowrap text-muted">{formatDateTime(a.createdAt)}</Td>
                <Td>{AUDIT_LABELS[a.action] ?? a.action}<div className="font-mono text-[11px] text-muted">{a.action}{a.entityType ? ` · ${a.entityType}` : ""}</div></Td>
                <Td>{a.actor ? <>{a.actor.name}<div className="text-xs text-muted">{a.actor.email}</div></> : <span className="text-muted">Sistema</span>}</Td>
                {all && <Td>{a.company?.name ?? "—"}</Td>}
                <Td className="font-mono text-xs text-muted">{a.ip ?? "—"}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <Pagination page={page} pageSize={pageSize} total={total} href={qs} />
    </>
  );
}
