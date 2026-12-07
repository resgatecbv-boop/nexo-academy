import Link from "next/link";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/rbac/context";
import { companyDashboard } from "@/server/dashboard";
import { AUDIT_LABELS } from "@/lib/audit";
import { formatDateTime, formatNumber } from "@/lib/format";
import { ButtonLink, Card, EmptyState } from "@/components/ui";
import { myLearning } from "@/server/learning";
import { salesSummary } from "@/server/commerce";
import { formatCurrency } from "@/lib/format";
import { ProgressBar, studyTime } from "@/components/progress";
import { monthlyUsage } from "@/server/ai/governance";

async function StudentSummary({ ctx, full }: { ctx: Awaited<ReturnType<typeof requireAuth>>; full: boolean }) {
  if (!ctx.companyId || !can(ctx, "learning.self")) return null;
  const m = await myLearning(ctx);
  if (m.list.length === 0) {
    return full ? (
      <EmptyState title="Seus cursos aparecerão aqui">
        Quando você for matriculado em um curso, ele aparecerá nesta página com o botão Continuar estudando. <Link href="/aprender/catalogo" className="text-brand hover:underline">Ver catálogo</Link>
      </EmptyState>
    ) : null;
  }
  return (
    <div className="mb-6 space-y-4">
      {m.continueAt && (
        <Card className="flex flex-wrap items-center gap-4 border-brand/40 bg-brand-soft/40">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-strong">Continuar estudando</p>
            <p className="mt-1 font-semibold">{m.continueAt.courseTitle}</p>
            <p className="text-sm text-muted">{m.continueAt.lessonTitle}</p>
          </div>
          <ButtonLink href={`/aprender/${m.continueAt.courseId}/aula/${m.continueAt.lessonId}`}>Continuar</ButtonLink>
        </Card>
      )}
      {full && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Cursos em andamento" value={m.inProgress.length} href="/aprender" />
            <Stat label="Cursos concluídos" value={m.completed.length} href="/aprender" />
            <Card className="min-w-0"><p className="text-sm text-muted">Tempo de estudo</p><p className="mt-2 text-3xl font-bold tracking-tight">{studyTime(m.secondsStudied)}</p></Card>
            <Stat label="Certificados" value={m.certificates} hint={m.certificatesExpiring ? `${m.certificatesExpiring} vencendo em 60 dias` : undefined} href="/certificados" />
          </div>
          <Card>
            <h2 className="mb-3 font-semibold">Meus cursos</h2>
            <ul className="space-y-3">
              {m.inProgress.slice(0, 5).map((e) => (
                <li key={e.id}><Link href={`/aprender/${e.courseId}`} className="text-sm font-medium hover:text-brand">{e.course.title}</Link><ProgressBar value={e.progressPercent} /></li>
              ))}
              {m.inProgress.length === 0 && <li className="text-sm text-muted">Nenhum curso em andamento.</li>}
            </ul>
          </Card>
        </>
      )}
    </div>
  );
}

export const metadata = { title: "Painel" };

function Stat({ label, value, hint, href }: { label: string; value: number; hint?: string; href?: string }) {
  const body = (
    <Card className="h-full min-w-0 border-t-2 border-t-brand/60 transition-shadow hover:shadow-md">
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
        <section className="mb-6 rounded-3xl bg-[linear-gradient(120deg,#151316,#80350e)] p-7 text-white sm:p-10"><p className="text-xs font-bold uppercase tracking-widest text-orange-300">Minha aprendizagem</p><h1 className="mt-2 text-3xl font-black sm:text-4xl">Olá, {first}!</h1><p className="mt-2 text-white/80">Bem-vindo à sua área de aprendizagem.</p>{can(ctx,"learning.self") && <div className="mt-5 flex flex-wrap gap-3"><ButtonLink href="/aprender">Meus cursos</ButtonLink><Link href="/aprender/catalogo" className="rounded-xl border border-white/30 px-4 py-2.5 text-sm font-semibold">Explorar catálogo</Link></div>}</section>
        <StudentSummary ctx={ctx} full />
      </>
    );
  }

  const d = await companyDashboard(ctx);
  const sales = can(ctx, "finance.read") ? await salesSummary(ctx) : null;
  const ai = can(ctx, "ai.manage") ? await monthlyUsage(ctx.companyId!) : null;
  return (
    <>
      <section className="mb-6 rounded-3xl bg-[linear-gradient(120deg,#151316,#80350e)] p-7 text-white sm:p-10"><p className="text-xs font-bold uppercase tracking-widest text-orange-300">Central de gestão</p><h1 className="mt-2 text-3xl font-black sm:text-4xl">Olá, {first}!</h1><p className="mt-2 text-white/80">Acompanhe os resultados da sua empresa em um só lugar.</p><div className="mt-5 flex flex-wrap gap-3">{(can(ctx,"courses.manage_all")||can(ctx,"courses.manage_own")) && <ButtonLink href="/painel/cursos">Criar curso</ButtonLink>}{can(ctx,"users.read") && <Link href="/painel/usuarios" className="rounded-xl border border-white/30 px-4 py-2.5 text-sm font-semibold">Gerenciar usuários</Link>}{can(ctx,"finance.read") && <Link href="/painel/vendas" className="rounded-xl border border-white/30 px-4 py-2.5 text-sm font-semibold">Ver vendas</Link>}</div></section>
      <StudentSummary ctx={ctx} full={false} />
      {sales && (
        <div className="mb-3 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Link href="/painel/vendas"><Card className="h-full min-w-0 transition-shadow hover:shadow-md"><p className="text-sm text-muted">Receita (30 dias)</p><p className="mt-2 text-3xl font-bold tracking-tight">{formatCurrency(sales.revenue30)}</p><p className="mt-1 text-xs text-muted">{sales.orders30} pedido(s) pago(s)</p></Card></Link>
          <Stat label="Aguardando pagamento" value={sales.pending} href="/painel/vendas?status=PENDING" />
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Cursos publicados" value={d.learning.published} hint={`${d.learning.drafts} em rascunho`} href="/painel/cursos" />
        <Stat label="Matrículas ativas" value={d.learning.enrollActive} hint={`${d.learning.enrollNew} nos últimos 30 dias`} />
        <Stat label="Matrículas concluídas" value={d.learning.enrollCompleted} />
        <Stat label="Horas estudadas" value={d.learning.hoursStudied} hint="Tempo validado pelo servidor" />
        <Stat label="Certificados (30 dias)" value={d.learning.certs30} hint={`${d.learning.certsExpiring} vencendo em 60 dias`} href={can(ctx, "certificates.manage") ? "/painel/certificados?f=vencendo" : undefined} />
        {ai && <Stat label="Uso de IA (mês)" value={ai.requests} hint={`${formatNumber(ai.tokens)} tokens`} href="/painel/ia/configuracoes" />}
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
                  <div className="mt-1 h-2 rounded-full bg-surface-2"><div className="h-2 rounded-full bg-brand" style={{ width: `${Math.min(100, Math.max(0, d.members ? (r.count / d.members) * 100 : 0))}%` }} /></div>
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
      <p className="mt-6 text-xs text-muted">Indicadores calculados com os registros da empresa ativa.</p>
    </>
  );
}
