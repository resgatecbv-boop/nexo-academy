import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/rbac/context";
import { listRules, TRIGGERS } from "@/server/automations";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { DeleteRule, RuleForm, ToggleRule } from "@/components/automation-forms";

export const metadata = { title: "Automações" };

const when = (r: { trigger: keyof typeof TRIGGERS; delayHours: number; inactiveDays: number | null }) =>
  r.trigger === "INACTIVE" ? `depois de ${r.inactiveDays} dia(s) sem entrar` : r.delayHours ? `${r.delayHours} hora(s) depois` : "logo em seguida";

export default async function AutomationsPage() {
  const ctx = await requireAuth();
  if (!can(ctx, "automations.manage")) redirect("/sem-permissao");
  const [rules, courses] = await Promise.all([
    listRules(ctx),
    db.course.findMany({ where: { companyId: ctx.companyId!, isTemplate: false, status: { not: "ARCHIVED" } }, orderBy: { title: "asc" }, select: { id: true, title: true } }),
  ]);
  return (
    <>
      <PageHeader title="Automações" description="E-mails e avisos que saem sozinhos: boas-vindas, recuperação de pedido não pago, aluno parado, conclusão e assinatura cancelada. Cada pessoa recebe uma vez por acontecimento e pode pedir para não receber mais." />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,520px)]">
        <div className="space-y-3">
          {rules.length === 0 && <EmptyState title="Nenhuma automação ainda">Crie a primeira ao lado. Os textos já vêm sugeridos.</EmptyState>}
          {rules.map((r) => (
            <Card key={r.id} className="space-y-3">
              <details>
                <summary className="flex cursor-pointer flex-wrap items-center gap-2">
                  <span className="text-lg font-semibold">{r.name}</span>
                  <Badge tone={r.active ? "green" : "gray"}>{r.active ? "Ligada" : "Pausada"}</Badge>
                </summary>
                <div className="mt-4 border-t border-line pt-4"><RuleForm rule={r} courses={courses} /></div>
              </details>
              <p className="text-sm text-muted">
                Quando: <b className="text-ink">{TRIGGERS[r.trigger].label}</b>{r.courseTitle && <> em <b className="text-ink">{r.courseTitle}</b></>}, {when(r)}.
                {" "}Por {[r.sendEmail && "e-mail", r.sendNotification && "aviso no aplicativo"].filter(Boolean).join(" e ")}.
              </p>
              <p className="text-sm">{r.sent30d} envio(s) nos últimos 30 dias.</p>
              <div className="flex flex-wrap gap-2"><ToggleRule id={r.id} active={r.active} /><DeleteRule id={r.id} /></div>
            </Card>
          ))}
        </div>
        <Card className="space-y-3 self-start">
          <h2 className="text-lg font-semibold">Nova automação</h2>
          <RuleForm courses={courses} />
        </Card>
      </div>
    </>
  );
}
