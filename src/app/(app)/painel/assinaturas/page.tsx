import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/rbac/context";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { sellableCoursesForCombo } from "@/server/commerce";
import { INTERVAL_LABEL, listPlans, listSubscribers } from "@/server/subscriptions";
import { Badge, Card, PageHeader, Table, Td, Th } from "@/components/ui";
import { PlanForm, TogglePlan } from "@/components/subscription-forms";

export const metadata = { title: "Assinaturas e clube" };

const STATUS: Record<string, ["green" | "amber" | "gray" | "red", string]> = { ACTIVE: ["green", "Ativa"], PAUSED: ["amber", "Pausada"], CANCELLED: ["gray", "Cancelada"], PENDING: ["amber", "Aguardando"] };
const money = (c: number) => (c / 100).toFixed(2).replace(".", ",");

export default async function PlansPage() {
  const ctx = await requireAuth();
  if (!can(ctx, "sales.manage")) redirect("/sem-permissao");
  const [plans, subs, courses] = await Promise.all([listPlans(ctx), listSubscribers(ctx), sellableCoursesForCombo(ctx)]);
  const choices = courses.map((c) => ({ id: c.id, title: c.title }));
  return (
    <>
      <PageHeader title="Assinaturas e clube" description="Cobrança recorrente pelo Mercado Pago (cartão). Cada pagamento aprovado libera os cursos do plano por mais um período; quem cancela mantém o acesso até o fim do período pago." />
      <div className="space-y-4">
        {plans.map((p) => (
          <Card key={p.id} className="space-y-3">
            <details>
              <summary className="flex cursor-pointer flex-wrap items-center gap-2">
                <span className="text-lg font-semibold">{p.name}</span>
                <span className="text-sm text-muted">{formatCurrency(p.priceCents)} {INTERVAL_LABEL[p.interval]}</span>
                <Badge tone={p.active ? "green" : "gray"}>{p.active ? "À venda" : "Fora da vitrine"}</Badge>
                <span className="text-sm text-muted">{p._count.subscriptions} assinante(s) ativo(s) · {p.allCourses ? "todos os cursos" : `${p.courses.length} curso(s)`}</span>
              </summary>
              <div className="mt-4 space-y-3">
                <PlanForm plan={{ id: p.id, name: p.name, description: p.description, price: money(p.priceCents), interval: p.interval, allCourses: p.allCourses, courseIds: p.courses.map((c) => c.courseId) }} courses={choices} />
                <p className="text-xs text-muted">Mudar o preço vale para novas assinaturas; quem já assina continua pagando o valor contratado.</p>
              </div>
            </details>
            <TogglePlan id={p.id} active={p.active} />
          </Card>
        ))}
        <Card className="space-y-3">
          <h2 className="text-lg font-semibold">Novo plano</h2>
          <PlanForm courses={choices} />
        </Card>
        <Card className="space-y-3">
          <h2 className="text-lg font-semibold">Assinantes</h2>
          {subs.length === 0 ? <p className="text-sm text-muted">Ninguém assinou ainda. A vitrine dos planos fica em /assinaturas.</p> : (
            <Table>
              <thead><tr><Th>Pessoa</Th><Th>Plano</Th><Th>Valor</Th><Th>Acesso até</Th><Th>Situação</Th></tr></thead>
              <tbody>
                {subs.map((s) => (
                  <tr key={s.id}>
                    <Td>{s.user.name}<div className="text-xs text-muted">{s.user.email}</div></Td>
                    <Td>{s.plan.name}{s.testMode && <div className="text-xs text-amber-700">teste</div>}</Td>
                    <Td>{formatCurrency(s.priceCents)} {INTERVAL_LABEL[s.interval]}</Td>
                    <Td>{s.currentPeriodEnd ? formatDateTime(s.currentPeriodEnd) : "—"}</Td>
                    <Td><Badge tone={STATUS[s.status][0]}>{STATUS[s.status][1]}</Badge></Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      </div>
    </>
  );
}
