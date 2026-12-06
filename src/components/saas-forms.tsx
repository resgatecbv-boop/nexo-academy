"use client";

import { ActionForm, ConfirmButton, SubmitButton } from "@/components/form";
import { Field, Input, Select, Textarea } from "@/components/ui";
import * as A from "@/app/actions/saas";

const Hidden = ({ v }: { v: Record<string, string> }) => <>{Object.entries(v).map(([k, val]) => <input key={k} type="hidden" name={k} value={val} />)}</>;
const num = (v: number | null | undefined) => (v == null ? "" : String(v));

type PlanV = {
  id: string; name: string; slug: string; description: string | null; priceCents: number; interval: string; trialDays: number;
  maxStudents: number | null; maxCourses: number | null; storageMb: number | null; aiTokensMonthly: number | null;
  customDomain: boolean; whiteLabel: boolean; sortOrder: number;
} | null;

export function PlanForm({ plan }: { plan: PlanV }) {
  const k = plan?.id ?? "new";
  return (
    <ActionForm action={A.savePlanAction} resetOnSuccess={!plan}>
      {(s) => (
        <>
          <Hidden v={{ id: plan?.id ?? "" }} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Nome do plano" name="name" error={s?.fieldErrors?.name}><Input id={`pl-name-${k}`} name="name" defaultValue={plan?.name} placeholder="Ex.: Profissional" /></Field>
            <Field label="Identificador" name="slug" error={s?.fieldErrors?.slug}><Input id={`pl-slug-${k}`} name="slug" defaultValue={plan?.slug} placeholder="profissional" /></Field>
          </div>
          <Field label="Descrição" name="description"><Textarea id={`pl-desc-${k}`} name="description" rows={2} defaultValue={plan?.description ?? ""} /></Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Preço (R$)" name="price" error={s?.fieldErrors?.price}><Input id={`pl-price-${k}`} name="price" inputMode="decimal" defaultValue={plan ? (plan.priceCents / 100).toFixed(2).replace(".", ",") : ""} /></Field>
            <Field label="Cobrança" name="interval"><Select id={`pl-int-${k}`} name="interval" defaultValue={plan?.interval ?? "MONTHLY"}><option value="MONTHLY">Mensal</option><option value="QUARTERLY">Trimestral</option><option value="SEMIANNUAL">Semestral</option><option value="YEARLY">Anual</option></Select></Field>
            <Field label="Teste grátis (dias)" name="trialDays" error={s?.fieldErrors?.trialDays}><Input id={`pl-trial-${k}`} name="trialDays" type="number" min={0} max={90} defaultValue={plan?.trialDays ?? 0} /></Field>
          </div>
          <p className="text-xs text-muted">Limites: deixe em branco para “sem limite”.</p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Alunos" name="maxStudents" error={s?.fieldErrors?.maxStudents}><Input id={`pl-st-${k}`} name="maxStudents" inputMode="numeric" defaultValue={num(plan?.maxStudents)} /></Field>
            <Field label="Cursos" name="maxCourses" error={s?.fieldErrors?.maxCourses}><Input id={`pl-co-${k}`} name="maxCourses" inputMode="numeric" defaultValue={num(plan?.maxCourses)} /></Field>
            <Field label="Armazenamento (MB)" name="storageMb" error={s?.fieldErrors?.storageMb}><Input id={`pl-sto-${k}`} name="storageMb" inputMode="numeric" defaultValue={num(plan?.storageMb)} /></Field>
            <Field label="IA (tokens/mês)" name="aiTokensMonthly" error={s?.fieldErrors?.aiTokensMonthly}><Input id={`pl-ai-${k}`} name="aiTokensMonthly" inputMode="numeric" defaultValue={num(plan?.aiTokensMonthly)} /></Field>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="customDomain" defaultChecked={plan?.customDomain} className="size-4 accent-[var(--brand)]" /> Domínio próprio</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="whiteLabel" defaultChecked={plan?.whiteLabel} className="size-4 accent-[var(--brand)]" /> White-label</label>
            <label className="flex items-center gap-2 text-sm">Ordem <Input id={`pl-ord-${k}`} name="sortOrder" type="number" min={0} className="w-20" defaultValue={plan?.sortOrder ?? 0} /></label>
          </div>
          <SubmitButton>{plan ? "Salvar plano" : "Criar plano"}</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function PlanActiveButton({ id, active }: { id: string; active: boolean }) {
  return (
    <ActionForm action={A.planActiveAction}>
      {() => (<><Hidden v={{ id, active: active ? "0" : "1" }} />
        {active ? <ConfirmButton variant="secondary" message="Desativar este plano? Quem já usa continua nele; ele só deixa de ser oferecido.">Desativar</ConfirmButton> : <SubmitButton variant="secondary">Reativar</SubmitButton>}</>)}
    </ActionForm>
  );
}

export function AssignPlanForm({ companyId, plans, current, suggested }: { companyId: string; plans: { id: string; name: string; trialDays: number }[]; current: boolean; suggested?: string }) {
  return (
    <ActionForm action={A.assignPlanAction}>
      {(s) => (
        <>
          <Hidden v={{ companyId }} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={current ? "Trocar para o plano" : "Plano"} name="planId" error={s?.fieldErrors?.planId}>
              <Select id="assign-plan" name="planId" defaultValue={suggested ?? ""}><option value="">Escolha…</option>{plans.map((p) => <option key={p.id} value={p.id}>{p.name}{p.trialDays ? ` (teste de ${p.trialDays} dias)` : ""}</option>)}</Select>
            </Field>
            {current ? <Hidden v={{ mode: "active" }} /> : (
              <Field label="Início" name="mode"><Select id="assign-mode" name="mode" defaultValue="active"><option value="active">Ativo (gera a 1ª fatura)</option><option value="trial">Período de teste</option></Select></Field>
            )}
          </div>
          <Field label="Observações internas" name="notes"><Input id="assign-notes" name="notes" placeholder="Ex.: contrato assinado em 06/12/2026" /></Field>
          <SubmitButton>{current ? "Trocar plano" : "Aplicar plano"}</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function SubscriptionButtons({ companyId, active }: { companyId: string; active: boolean }) {
  return (
    <div className="flex flex-wrap gap-2">
      {active && <ActionForm action={A.cancelSubscriptionAction}>{() => (<><Hidden v={{ companyId }} /><ConfirmButton message="Cancelar a assinatura? Faturas em aberto são canceladas e a empresa não poderá cadastrar novos alunos, cursos ou arquivos.">Cancelar assinatura</ConfirmButton></>)}</ActionForm>}
      <ActionForm action={A.removeSubscriptionAction}>{() => (<><Hidden v={{ companyId }} /><ConfirmButton variant="secondary" message="Remover a assinatura? A empresa passa a ser de uso interno, sem limites de plano.">Tornar uso interno</ConfirmButton></>)}</ActionForm>
    </div>
  );
}

export function InvoiceActions({ id, companyId }: { id: string; companyId: string }) {
  return (
    <div className="space-y-2">
      <ActionForm action={A.invoicePaidAction}>
        {(s) => (
          <div className="flex flex-wrap items-start gap-2">
            <Hidden v={{ id, companyId }} />
            <div className="min-w-0 flex-1"><label className="sr-only" htmlFor={`paid-${id}`}>Como foi pago</label><Input id={`paid-${id}`} name="note" placeholder="Como foi pago (ex.: Pix 06/12)" />{s?.fieldErrors?.note && <p className="mt-1 text-xs text-red-600">{s.fieldErrors.note[0]}</p>}</div>
            <SubmitButton variant="secondary">Registrar pagamento</SubmitButton>
          </div>
        )}
      </ActionForm>
      <ActionForm action={A.voidInvoiceAction}>{() => (<><Hidden v={{ id, companyId }} /><ConfirmButton variant="secondary" message="Cancelar esta fatura?">Cancelar fatura</ConfirmButton></>)}</ActionForm>
    </div>
  );
}

export function RequestPlanButton({ planId, label }: { planId: string; label: string }) {
  return <ActionForm action={A.requestPlanAction}>{() => (<><Hidden v={{ planId }} /><SubmitButton variant="secondary" pendingText="Enviando…">{label}</SubmitButton></>)}</ActionForm>;
}

export function DomainForm() {
  return (
    <ActionForm action={A.addDomainAction} resetOnSuccess>
      {(s) => (
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1"><Field label="Domínio" name="domain" error={s?.fieldErrors?.domain}><Input id="domain" name="domain" placeholder="cursos.suaempresa.com.br" autoCapitalize="none" spellCheck={false} /></Field></div>
          <SubmitButton>Adicionar domínio</SubmitButton>
        </div>
      )}
    </ActionForm>
  );
}

export function DomainActions({ id, verified, primary }: { id: string; verified: boolean; primary: boolean }) {
  return (
    <div className="flex flex-wrap gap-2">
      {!verified && <ActionForm action={A.verifyDomainAction}>{() => (<><Hidden v={{ id }} /><SubmitButton pendingText="Consultando DNS…">Verificar</SubmitButton></>)}</ActionForm>}
      {verified && !primary && <ActionForm action={A.primaryDomainAction}>{() => (<><Hidden v={{ id }} /><SubmitButton variant="secondary">Tornar principal</SubmitButton></>)}</ActionForm>}
      <ActionForm action={A.removeDomainAction}>{() => (<><Hidden v={{ id }} /><ConfirmButton variant="secondary" message="Remover este domínio? O endereço deixa de abrir o ambiente da empresa.">Remover</ConfirmButton></>)}</ActionForm>
    </div>
  );
}
