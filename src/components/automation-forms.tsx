"use client";

import { useState } from "react";
import { ActionForm, ConfirmButton, SubmitButton } from "@/components/form";
import { Field, Input, Select, Textarea } from "@/components/ui";
import * as A from "@/app/actions/automations";

type Trigger = "ORDER_PAID" | "ORDER_PENDING" | "ENROLLED" | "COURSE_COMPLETED" | "INACTIVE" | "SUBSCRIPTION_CANCELLED";
type Rule = { id: string; name: string; trigger: Trigger; courseId: string | null; delayHours: number; inactiveDays: number | null; sendEmail: boolean; sendNotification: boolean; subject: string; message: string };

const LABEL: Record<Trigger, string> = {
  ORDER_PAID: "Compra aprovada",
  ORDER_PENDING: "Pedido não pago (carrinho abandonado)",
  ENROLLED: "Matrícula em curso",
  COURSE_COMPLETED: "Curso concluído",
  INACTIVE: "Aluno parado há alguns dias",
  SUBSCRIPTION_CANCELLED: "Assinatura cancelada",
};

/** Sugestões de texto para começar rápido (a escola edita como quiser). */
const SUGGEST: Record<Trigger, { name: string; subject: string; message: string; delay: number }> = {
  ORDER_PAID: { name: "Boas-vindas após a compra", delay: 0, subject: "Bem-vindo(a), {nome}! Seu acesso está liberado", message: "Olá, {nome}!\n\nSua compra de {curso} foi aprovada e o acesso já está liberado.\n\nComece agora: {link}\n\nBons estudos!" },
  ORDER_PENDING: { name: "Recuperar pedido não pago", delay: 2, subject: "{nome}, seu pedido está esperando por você", message: "Olá, {nome}!\n\nVimos que o pagamento de {curso} ainda não foi concluído. Se precisar, é só finalizar por aqui: {link}\n\nQualquer dúvida, responda este e-mail." },
  ENROLLED: { name: "Boas-vindas ao curso", delay: 0, subject: "Você já pode começar {curso}", message: "Olá, {nome}!\n\nSua matrícula em {curso} está ativa. Acesse a primeira aula: {link}" },
  COURSE_COMPLETED: { name: "Parabéns pela conclusão", delay: 1, subject: "Parabéns, {nome}! Você concluiu {curso}", message: "Olá, {nome}!\n\nParabéns por concluir {curso}. Seu certificado está disponível em: {link}\n\nQue tal continuar aprendendo com a gente?" },
  INACTIVE: { name: "Reengajar aluno parado", delay: 0, subject: "{nome}, sentimos sua falta em {curso}", message: "Olá, {nome}!\n\nFaz alguns dias que você não entra em {curso}. Continue de onde parou: {link}" },
  SUBSCRIPTION_CANCELLED: { name: "Reconquistar assinante", delay: 24, subject: "{nome}, as portas continuam abertas", message: "Olá, {nome}!\n\nSentimos muito por ver você sair do {curso}. Se quiser voltar, é só assinar de novo: {link}" },
};

export function RuleForm({ rule, courses }: { rule?: Rule; courses: { id: string; title: string }[] }) {
  const [trigger, setTrigger] = useState<Trigger>(rule?.trigger ?? "ORDER_PAID");
  const s0 = rule ?? null;
  const sug = SUGGEST[trigger];
  // Ao trocar o gatilho numa automação nova, os campos recebem a sugestão daquele gatilho.
  const k = s0 ? s0.id : trigger;
  return (
    <ActionForm action={A.saveRuleAction} resetOnSuccess={!rule}>
      {(s) => (
        <>
          {rule && <input type="hidden" name="id" value={rule.id} />}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Quando acontecer" name="trigger">
              <Select name="trigger" value={trigger} onChange={(e) => setTrigger(e.target.value as Trigger)}>
                {(Object.keys(LABEL) as Trigger[]).map((t) => <option key={t} value={t}>{LABEL[t]}</option>)}
              </Select>
            </Field>
            <Field label="Nome da automação" name="name" error={s?.fieldErrors?.name}><Input key={`n-${k}`} name="name" defaultValue={s0?.name ?? sug.name} /></Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {trigger !== "SUBSCRIPTION_CANCELLED" && (
              <Field label="Só para o curso (opcional)" name="courseId">
                <Select name="courseId" defaultValue={s0?.courseId ?? ""}>
                  <option value="">Todos os cursos</option>
                  {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
                </Select>
              </Field>
            )}
            {trigger === "INACTIVE" ? (
              <Field label="Depois de quantos dias sem entrar" name="inactiveDays" error={s?.fieldErrors?.inactiveDays}><Input name="inactiveDays" type="number" min={1} max={365} defaultValue={s0?.inactiveDays ?? 7} /></Field>
            ) : (
              <Field label="Esperar quantas horas antes de enviar" name="delayHours" hint="0 envia em poucos minutos." error={s?.fieldErrors?.delayHours}><Input key={`d-${k}`} name="delayHours" type="number" min={0} max={2160} defaultValue={s0?.delayHours ?? sug.delay} /></Field>
            )}
          </div>
          <Field label="Assunto (e título do aviso)" name="subject" error={s?.fieldErrors?.subject}><Input key={`s-${k}`} name="subject" defaultValue={s0?.subject ?? sug.subject} /></Field>
          <Field label="Mensagem" name="message" hint="Use {nome}, {curso}, {link} e {escola}: são trocados pelos dados de cada pessoa." error={s?.fieldErrors?.message}><Textarea key={`m-${k}`} name="message" rows={6} defaultValue={s0?.message ?? sug.message} /></Field>
          <div className="flex flex-wrap gap-4 text-sm font-medium">
            <label className="flex items-center gap-2"><input type="checkbox" name="sendEmail" value="1" defaultChecked={s0?.sendEmail ?? true} className="size-4 accent-[var(--brand)]" /> Enviar por e-mail</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="sendNotification" value="1" defaultChecked={s0?.sendNotification ?? true} className="size-4 accent-[var(--brand)]" /> Aviso no aplicativo e no celular</label>
          </div>
          <SubmitButton>{rule ? "Salvar automação" : "Criar automação"}</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function ToggleRule({ id, active }: { id: string; active: boolean }) {
  return (
    <ActionForm action={A.toggleRuleAction} className="inline-block">
      {() => (<><input type="hidden" name="id" value={id} /><input type="hidden" name="active" value={active ? "0" : "1"} /><SubmitButton variant="secondary" pendingText="Salvando…">{active ? "Pausar" : "Ligar"}</SubmitButton></>)}
    </ActionForm>
  );
}

export function DeleteRule({ id }: { id: string }) {
  return (
    <ActionForm action={A.deleteRuleAction} className="inline-block">
      {() => (<><input type="hidden" name="id" value={id} /><ConfirmButton message="Excluir esta automação?">Excluir</ConfirmButton></>)}
    </ActionForm>
  );
}

export function OptOutForm({ c, u, s }: { c: string; u: string; s: string }) {
  return (
    <ActionForm action={A.optOutAction}>
      {(st) => st?.ok ? null : (
        <>
          <input type="hidden" name="c" value={c} /><input type="hidden" name="u" value={u} /><input type="hidden" name="s" value={s} />
          <SubmitButton pendingText="Confirmando…">Não quero mais receber</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}
