import Link from "next/link";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/rbac/context";
import { companyDashboard } from "@/server/dashboard";
import { AUDIT_LABELS } from "@/lib/audit";
import { formatDateTime, formatNumber } from "@/lib/format";
import { Card, EmptyState, PageHeader } from "@/components/ui";

export const metadata = { title: "Painel" };

function Stat({ label, value, hint, href }: { label: string; value: number; hint?: string; href?: string }) {
  const body = (
    <Card className="h-full min-w-0 transition-shadow hover:shadow-md">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-2 text-3xl font-bold tracking-tight">{formatNumber(value)}</p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </Card>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

export default async function Dashboard() {
  const ctx = await requireAuth();
  const first = ctx.name.split(" ")[0];

  if (!can(ctx, "dashboard.view")) {
    return (
      <>
        <PageHeader title={`Olá, ${first}!`} description="Bem-vindo à sua área de aprendizagem." />
        <EmptyState title="Seus cursos aparecerão aqui">
          Assim que você for matriculado em um curso, ele aparecerá nesta página com o botão Continuar estudando.
        </EmptyState>
      </>
    );
  }

  const d = await companyDashboard(ctx);
  return (
    <>
      <PageHeader title={`Olá, ${first}!`} description="Visão geral da empresa ativa. Todos os números vêm do banco de dados." />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Usuários vinculados" value={d.members} href="/painel/usuarios" />
        <Stat label="Ativos" value={d.active} href="/painel/usuarios?status=ACTIVE" />
        <Stat label="Novos (30 dias)" value={d.newMembers} />
        <Stat label="Acessaram (7 dias)" value={d.activeLast7} />
        <Stat label="Aguardando ativação" value={d.pending} href="/painel/usuarios?status=PENDING" />
        <Stat label="Suspensos" value={d.suspended} href="/painel/usuarios?status=SUSPENDED" />
        <Stat label="Cargos personalizados" value={d.customRoles} href="/painel/cargos" />
        {d.platform && <Stat label="Empresas ativas" value={d.platform.activeCompanies} hint={`${d.platform.companies} no total · ${d.platform.users} contas`} href="/painel/empresas" />}
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="font-semibold">Usuários por cargo</h2>
          {d.roleCounts.length === 0 ? <p className="mt-3 text-sm text-muted">Nenhum usuário vinculado.</p> : (
            <ul className="mt-4 space-y-3">
              {d.roleCounts.map((r) => (
                <li key={r.name}>
                  <div className="flex justify-between text-sm"><span>{r.name}</span><span className="font-semibold">{r.count}</span></div>
                  <div className="mt-1 h-2 rounded-full bg-surface-2"><div className="h-2 rounded-full bg-brand" style={{ width: `${Math.max(4, (r.count / d.members) * 100)}%` }} /></div>
                </li>
              ))}
            </ul>
          )}
        </Card>
        {can(ctx, "audit.read") && (
          <Card>
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">Atividade recente</h2>
              <Link href="/painel/auditoria" className="text-sm text-brand hover:underline">Ver auditoria</Link>
            </div>
            <ul className="mt-4 divide-y divide-line">
              {d.recent.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span className="truncate">{AUDIT_LABELS[a.action] ?? a.action}{a.actor ? ` · ${a.actor.name}` : ""}</span>
                  <span className="shrink-0 text-xs text-muted">{formatDateTime(a.createdAt)}</span>
                </li>
              ))}
              {d.recent.length === 0 && <li className="py-2 text-sm text-muted">Sem eventos ainda.</li>}
            </ul>
          </Card>
        )}
      </div>
      <p className="mt-6 text-xs text-muted">Indicadores de cursos, vendas, certificados e IA serão incluídos quando esses módulos forem implantados (Etapas 2 a 5).</p>
    </>
  );
}
