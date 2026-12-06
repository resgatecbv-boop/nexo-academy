"use client";

import { useState } from "react";
import { ActionForm, ConfirmButton, SubmitButton } from "@/components/form";
import { Field, Input, Select, Textarea } from "@/components/ui";
import * as A from "@/app/actions/marketplace";

const Hidden = ({ v }: { v: Record<string, string> }) => <>{Object.entries(v).map(([k, val]) => <input key={k} type="hidden" name={k} value={val} />)}</>;
const pct = (bp: number | null | undefined) => (bp == null ? "" : (bp / 100).toString().replace(".", ","));

type PartnerV = { tradeName: string; documentType: string; phone: string | null; area: string | null; bio: string | null } | null;

export function PartnerForm({ kind, p }: { kind: "seller" | "affiliate"; p: PartnerV }) {
  return (
    <ActionForm action={A.applyPartnerAction}>
      {(s) => (
        <>
          <Hidden v={{ kind }} />
          <Field label={kind === "seller" ? "Nome comercial" : "Nome de divulgação"} name="tradeName" error={s?.fieldErrors?.tradeName}><Input id="tradeName" name="tradeName" defaultValue={p?.tradeName} maxLength={120} /></Field>
          <div className="grid gap-3 sm:grid-cols-[8rem_1fr]">
            <Field label="Documento" name="documentType"><Select id="documentType" name="documentType" defaultValue={p?.documentType ?? "CPF"}><option value="CPF">CPF</option><option value="CNPJ">CNPJ</option></Select></Field>
            <Field label="Número" name="document" error={s?.fieldErrors?.document} hint={p ? "Informe novamente para atualizar o cadastro." : "Usado só para a validação no provedor de pagamentos e fiscal."}><Input id="document" name="document" inputMode="numeric" autoComplete="off" /></Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Telefone" name="phone"><Input id="phone" name="phone" defaultValue={p?.phone ?? ""} inputMode="tel" /></Field>
            <Field label="Área de atuação" name="area"><Input id="area" name="area" defaultValue={p?.area ?? ""} placeholder="Ex.: Segurança do trabalho" /></Field>
          </div>
          <Field label="Apresentação" name="bio"><Textarea id="bio" name="bio" rows={3} defaultValue={p?.bio ?? ""} maxLength={3000} /></Field>
          <SubmitButton>{p ? "Atualizar cadastro" : "Enviar cadastro para análise"}</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function ConnectAccount() {
  return <ActionForm action={A.connectAccountAction}>{() => <SubmitButton pendingText="Conectando…">Conectar conta de recebimento</SubmitButton>}</ActionForm>;
}

export function RequestPayout({ disabled }: { disabled?: boolean }) {
  return (
    <ActionForm action={A.requestPayoutAction}>
      {() => disabled ? <p className="text-sm text-muted">Sem saldo disponível para repasse.</p> : <ConfirmButton variant="primary" message="Solicitar o repasse de todo o saldo disponível?">Solicitar repasse</ConfirmButton>}
    </ActionForm>
  );
}

export function SettingsForm({ st }: { st: { platformShareBp: number; feePolicy: string; releaseDays: number; affiliateCookieDays: number; minPayoutCents: number; sellersEnabled: boolean; affiliatesEnabled: boolean } }) {
  return (
    <ActionForm action={A.saveSettingsAction}>
      {(s) => (
        <>
          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="sellersEnabled" defaultChecked={st.sellersEnabled} className="size-4 accent-[var(--brand)]" /> Aceitar vendedores e produtores</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="affiliatesEnabled" defaultChecked={st.affiliatesEnabled} className="size-4 accent-[var(--brand)]" /> Programa de afiliados</label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Taxa da plataforma (%)" name="platformShare" error={s?.fieldErrors?.platformShare} hint="Parte da escola nas vendas de vendedores. O vendedor recebe o restante, menos a comissão do afiliado."><Input id="platformShare" name="platformShare" inputMode="decimal" defaultValue={pct(st.platformShareBp)} /></Field>
            <Field label="Tarifas do provedor" name="feePolicy" hint="Como as tarifas de pagamento entram na divisão."><Select id="feePolicy" name="feePolicy" defaultValue={st.feePolicy}>
              <option value="PROPORTIONAL">Descontadas antes da divisão (todos pagam proporcionalmente)</option>
              <option value="PLATFORM">Pagas pela plataforma</option>
              <option value="SELLER">Pagas pelo vendedor</option>
            </Select></Field>
            <Field label="Prazo de garantia (dias)" name="releaseDays" error={s?.fieldErrors?.releaseDays} hint="Comissões ficam retidas para cobrir reembolsos antes de liberar o repasse."><Input id="releaseDays" name="releaseDays" type="number" min={0} max={180} defaultValue={st.releaseDays} /></Field>
            <Field label="Validade do link de afiliado (dias)" name="affiliateCookieDays"><Input id="affiliateCookieDays" name="affiliateCookieDays" type="number" min={1} max={180} defaultValue={st.affiliateCookieDays} /></Field>
            <Field label="Repasse mínimo (R$)" name="minPayout" error={s?.fieldErrors?.minPayout}><Input id="minPayout" name="minPayout" inputMode="decimal" defaultValue={(st.minPayoutCents / 100).toFixed(2).replace(".", ",")} /></Field>
          </div>
          <SubmitButton>Salvar regras</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function PartnerStatusForm({ id, kind, status }: { id: string; kind: "seller" | "affiliate"; status: string }) {
  const [next, setNext] = useState(status === "APPROVED" ? "SUSPENDED" : "APPROVED");
  return (
    <ActionForm action={A.partnerStatusAction}>
      {() => (
        <div className="flex flex-wrap items-end gap-2">
          <Hidden v={{ id, kind }} />
          <label className="sr-only" htmlFor={`st-${kind}-${id}`}>Nova situação</label>
          <Select id={`st-${kind}-${id}`} name="status" value={next} onChange={(e) => setNext(e.target.value)} className="w-36">
            {status !== "APPROVED" && <option value="APPROVED">Aprovar</option>}
            {status === "APPROVED" && <option value="SUSPENDED">Suspender</option>}
            {status === "PENDING" && <option value="REJECTED">Recusar</option>}
          </Select>
          {next !== "APPROVED" && <><label className="sr-only" htmlFor={`note-${kind}-${id}`}>Motivo</label><Input id={`note-${kind}-${id}`} name="note" placeholder="Motivo (enviado ao parceiro)" className="w-56" /></>}
          <SubmitButton variant="secondary">Aplicar</SubmitButton>
        </div>
      )}
    </ActionForm>
  );
}

export function ShareForm({ id, bp }: { id: string; bp: number | null }) {
  return (
    <ActionForm action={A.sellerShareAction}>
      {() => (
        <div className="flex items-end gap-2">
          <Hidden v={{ id }} />
          <label className="sr-only" htmlFor={`sh-${id}`}>Participação do vendedor (%)</label>
          <Input id={`sh-${id}`} name="share" defaultValue={pct(bp)} placeholder="padrão" inputMode="decimal" className="w-24" />
          <SubmitButton variant="ghost">Salvar</SubmitButton>
        </div>
      )}
    </ActionForm>
  );
}

type Opt = { id: string; name: string };
export function ProductForm({ c, sellers }: { c: { id: string; sellerId: string | null; affiliateBp: number | null; coproducers: { partnerId: string; shareBp: number }[] }; sellers: Opt[] }) {
  const [rows, setRows] = useState(c.coproducers.map((x) => ({ partnerId: x.partnerId, share: pct(x.shareBp) })));
  return (
    <ActionForm action={A.saveProductAction}>
      {() => (
        <>
          <Hidden v={{ courseId: c.id }} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Vendedor responsável" name="sellerId" hint="Vazio = produto da própria escola.">
              <Select id={`sel-${c.id}`} name="sellerId" defaultValue={c.sellerId ?? ""}>
                <option value="">Produto da escola</option>
                {sellers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
            </Field>
            <Field label="Comissão de afiliado (%)" name="affiliate" hint="Vazio = não liberado para afiliados."><Input id={`aff-${c.id}`} name="affiliate" defaultValue={pct(c.affiliateBp)} inputMode="decimal" /></Field>
          </div>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Coprodutores (percentual da parte do vendedor)</legend>
            {rows.map((r, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2">
                <label className="sr-only" htmlFor={`cp-${c.id}-${i}`}>Coprodutor</label>
                <Select id={`cp-${c.id}-${i}`} name="coPartner" value={r.partnerId} onChange={(e) => setRows((x) => x.map((y, j) => (j === i ? { ...y, partnerId: e.target.value } : y)))} className="w-56">
                  <option value="">Escolha</option>
                  {sellers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </Select>
                <label className="sr-only" htmlFor={`cs-${c.id}-${i}`}>Percentual</label>
                <Input id={`cs-${c.id}-${i}`} name="coShare" value={r.share} onChange={(e) => setRows((x) => x.map((y, j) => (j === i ? { ...y, share: e.target.value } : y)))} inputMode="decimal" className="w-24" placeholder="%" />
                <button type="button" className="text-sm text-muted hover:text-red-600" onClick={() => setRows((x) => x.filter((_, j) => j !== i))}>Remover</button>
              </div>
            ))}
            <button type="button" className="text-sm text-brand hover:underline" onClick={() => setRows((x) => [...x, { partnerId: "", share: "" }])}>Adicionar coprodutor</button>
          </fieldset>
          <SubmitButton variant="secondary">Salvar produto</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function ProcessPayout({ id, providerLabel, canProvider }: { id: string; providerLabel: string | null; canProvider: boolean }) {
  return (
    <div className="space-y-2">
      {canProvider && (
        <ActionForm action={A.processPayoutAction}>{() => <><Hidden v={{ id, mode: "provider" }} /><ConfirmButton variant="primary" message="Transferir agora pelo provedor configurado?">Transferir ({providerLabel})</ConfirmButton></>}</ActionForm>
      )}
      <details className="text-sm">
        <summary className="cursor-pointer text-muted">Registrar transferência feita no provedor</summary>
        <ActionForm action={A.processPayoutAction} className="mt-2">
          {(s) => (
            <div className="flex flex-wrap items-end gap-2">
              <Hidden v={{ id, mode: "manual" }} />
              <div className="min-w-0 flex-1"><Field label="Identificador da transferência" name="transferRef" error={s?.fieldErrors?.transferRef}><Input id={`ref-${id}`} name="transferRef" /></Field></div>
              <SubmitButton variant="secondary">Registrar como pago</SubmitButton>
            </div>
          )}
        </ActionForm>
      </details>
      <details className="text-sm">
        <summary className="cursor-pointer text-muted">Cancelar</summary>
        <ActionForm action={A.cancelPayoutAction} className="mt-2">
          {() => (
            <div className="flex flex-wrap items-end gap-2">
              <Hidden v={{ id }} />
              <div className="min-w-0 flex-1"><Field label="Motivo" name="reason"><Input id={`rs-${id}`} name="reason" /></Field></div>
              <SubmitButton variant="secondary">Cancelar repasse</SubmitButton>
            </div>
          )}
        </ActionForm>
      </details>
    </div>
  );
}

export function CopyLink({ url }: { url: string }) {
  const [ok, setOk] = useState(false);
  return (
    <div className="flex min-w-0 items-center gap-2">
      <code className="min-w-0 flex-1 truncate rounded bg-surface-2 px-2 py-1 text-xs">{url}</code>
      <button type="button" className="min-h-9 shrink-0 rounded-lg border border-line px-3 text-sm hover:bg-surface-2" onClick={() => navigator.clipboard.writeText(url).then(() => { setOk(true); setTimeout(() => setOk(false), 1500); })}>{ok ? "Copiado" : "Copiar"}</button>
    </div>
  );
}
