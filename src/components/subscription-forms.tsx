"use client";

import { ActionForm, ConfirmButton, SubmitButton } from "@/components/form";
import { Field, Input, Select, Textarea } from "@/components/ui";
import * as A from "@/app/actions/subscriptions";

type C = { id: string; title: string };
type Plan = { id: string; name: string; description: string | null; price: string; interval: string; allCourses: boolean; courseIds: string[] };

export function PlanForm({ plan, courses }: { plan?: Plan; courses: C[] }) {
  return (
    <ActionForm action={A.savePlanAction} resetOnSuccess={!plan}>
      {(s) => (
        <>
          {plan && <input type="hidden" name="id" value={plan.id} />}
          <div className="grid gap-3 sm:grid-cols-[1fr_160px_180px]">
            <Field label="Nome do plano" name="name" error={s?.fieldErrors?.name}><Input name="name" defaultValue={plan?.name} placeholder="Clube NR completo" /></Field>
            <Field label="Preço (R$)" name="price" error={s?.fieldErrors?.price}><Input name="price" inputMode="decimal" defaultValue={plan?.price} placeholder="49,90" /></Field>
            <Field label="Cobrança" name="interval"><Select name="interval" defaultValue={plan?.interval ?? "MONTHLY"}><option value="MONTHLY">Mensal</option><option value="QUARTERLY">Trimestral</option><option value="YEARLY">Anual</option></Select></Field>
          </div>
          <Field label="Descrição" name="description"><Textarea name="description" rows={2} defaultValue={plan?.description ?? ""} /></Field>
          <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" name="allCourses" value="1" defaultChecked={plan?.allCourses} className="size-4 accent-[var(--brand)]" /> Clube: todos os cursos publicados (inclusive os que forem publicados depois)</label>
          <fieldset>
            <legend className="mb-2 text-sm font-medium">Ou escolha os cursos do plano</legend>
            <div className="max-h-60 space-y-1 overflow-auto rounded-lg border border-line p-2">
              {courses.map((c) => (
                <label key={c.id} className="flex items-center gap-3 rounded px-2 py-1.5 text-sm hover:bg-surface-2">
                  <input type="checkbox" name="courses" value={c.id} defaultChecked={plan?.courseIds.includes(c.id)} className="size-4 accent-[var(--brand)]" />
                  <span>{c.title}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <SubmitButton>{plan ? "Salvar plano" : "Criar plano"}</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function TogglePlan({ id, active }: { id: string; active: boolean }) {
  return (
    <ActionForm action={A.togglePlanAction} className="inline-block">
      {() => (<><input type="hidden" name="id" value={id} /><input type="hidden" name="active" value={active ? "0" : "1"} /><SubmitButton variant="secondary" pendingText="Salvando…">{active ? "Tirar da vitrine" : "Pôr à venda"}</SubmitButton></>)}
    </ActionForm>
  );
}

export function SubscribeButton({ planId }: { planId: string }) {
  return (
    <ActionForm action={A.subscribeAction}>
      {() => (<><input type="hidden" name="planId" value={planId} /><SubmitButton className="w-full" pendingText="Abrindo pagamento…">Assinar</SubmitButton></>)}
    </ActionForm>
  );
}

export function CancelSubscription({ id }: { id: string }) {
  return (
    <ActionForm action={A.cancelSubscriptionAction} className="inline-block">
      {() => (<><input type="hidden" name="id" value={id} /><ConfirmButton message="Cancelar a renovação? Você continua com acesso até o fim do período já pago.">Cancelar renovação</ConfirmButton></>)}
    </ActionForm>
  );
}

export function SimulateCharge({ id }: { id: string }) {
  const btn = (outcome: string, label: string, variant: "primary" | "danger" = "primary") => (
    <ActionForm action={A.simulateSubscriptionChargeAction} key={outcome}>
      {() => <><input type="hidden" name="id" value={id} /><input type="hidden" name="outcome" value={outcome} /><SubmitButton variant={variant} className="w-full" pendingText="Enviando notificação…">{label}</SubmitButton></>}
    </ActionForm>
  );
  return <div className="space-y-2">{btn("ok", "Simular cobrança aprovada")}{btn("reject", "Simular cobrança recusada", "danger")}</div>;
}
