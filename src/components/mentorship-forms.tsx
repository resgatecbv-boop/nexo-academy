"use client";

import { useState } from "react";
import { ActionForm, ConfirmButton, SubmitButton } from "@/components/form";
import { Field, Input, Select, Textarea, cx } from "@/components/ui";
import * as A from "@/app/actions/mentorship";
import { addToCartAction } from "@/app/actions/commerce";

export type SlotView = { iso: string; day: string; time: string };

const Hidden = ({ v }: { v: Record<string, string> }) => <>{Object.entries(v).map(([k, val]) => <input key={k} type="hidden" name={k} value={val} />)}</>;

/** Escolha de horário agrupada por dia. */
function SlotPicker({ slots, name = "startsAt" }: { slots: SlotView[]; name?: string }) {
  const days = [...new Set(slots.map((s) => s.day))];
  const [day, setDay] = useState(days[0]);
  return (
    <div className="space-y-3">
      <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Dias">
        {days.map((d) => (
          <button key={d} type="button" role="tab" aria-selected={d === day} onClick={() => setDay(d)}
            className={cx("whitespace-nowrap rounded-full border px-3 py-1.5 text-sm", d === day ? "border-brand bg-brand text-brand-fg" : "border-line hover:border-brand")}>{d}</button>
        ))}
      </div>
      {days.map((d) => (
        <div key={d} hidden={d !== day} className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {slots.filter((s) => s.day === d).map((s) => (
            <label key={s.iso} className="cursor-pointer">
              <input type="radio" name={name} value={s.iso} className="peer sr-only" required />
              <span className="block rounded-lg border border-line px-2 py-2 text-center text-sm peer-checked:border-brand peer-checked:bg-brand/10 peer-checked:font-semibold peer-focus-visible:ring-2 peer-focus-visible:ring-brand">{s.time}</span>
            </label>
          ))}
        </div>
      ))}
    </div>
  );
}

export function BookForm({ mentorId, slots }: { mentorId: string; slots: SlotView[] }) {
  return (
    <ActionForm action={A.bookAction}>
      {(s) => (
        <>
          <Hidden v={{ mentorId }} />
          <SlotPicker slots={slots} />
          <Field label="Tema da sessão" name="topic" error={s?.fieldErrors?.topic}><Input id="topic" name="topic" maxLength={200} required placeholder="Ex.: preparação para entrevista de bombeiro civil" /></Field>
          <Field label="Dúvidas e contexto (opcional)" name="questions"><Textarea id="questions" name="questions" rows={3} maxLength={3000} /></Field>
          <SubmitButton pendingText="Agendando…">Agendar sessão</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function RescheduleForm({ id, slots, back = "student" }: { id: string; slots: SlotView[]; back?: "student" | "mentor" }) {
  return (
    <ActionForm action={A.rescheduleAction}>
      {() => (<><Hidden v={{ id, back }} /><SlotPicker slots={slots} /><SubmitButton pendingText="Reagendando…">Confirmar novo horário</SubmitButton></>)}
    </ActionForm>
  );
}

export function BuyPackage({ pkg, mentorId, free }: { pkg: string; mentorId: string; free: boolean }) {
  return free ? (
    <ActionForm action={A.claimFreeAction}>{() => <><Hidden v={{ packageId: pkg, mentorId }} /><SubmitButton variant="secondary" pendingText="Liberando…">Resgatar grátis</SubmitButton></>}</ActionForm>
  ) : (
    <ActionForm action={addToCartAction}>{() => <><Hidden v={{ packageId: pkg, back: `/mentorias/${mentorId}`, go: "cart" }} /><SubmitButton pendingText="Adicionando…">Comprar</SubmitButton></>}</ActionForm>
  );
}

export function CancelForm({ id, warn, needReason }: { id: string; warn: string; needReason?: boolean }) {
  return (
    <ActionForm action={A.cancelBookingAction}>
      {() => (
        <>
          <Hidden v={{ id }} />
          <Field label={needReason ? "Motivo (enviado ao aluno)" : "Motivo (opcional)"} name="reason"><Input id={`reason-${id}`} name="reason" maxLength={500} required={needReason} /></Field>
          <ConfirmButton variant="secondary" message={warn}>Cancelar sessão</ConfirmButton>
        </>
      )}
    </ActionForm>
  );
}

export function RateForm({ id }: { id: string }) {
  return (
    <ActionForm action={A.rateAction}>
      {(s) => (
        <>
          <Hidden v={{ id }} />
          <fieldset>
            <legend className="mb-1 text-sm font-medium">Sua avaliação</legend>
            <div className="flex gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <label key={n} className="cursor-pointer">
                  <input type="radio" name="rating" value={n} className="peer sr-only" required />
                  <span className="block rounded-lg border border-line px-3 py-1.5 text-sm peer-checked:border-brand peer-checked:bg-brand peer-checked:text-brand-fg" aria-label={`${n} estrela(s)`}>{n} ★</span>
                </label>
              ))}
            </div>
            {s?.fieldErrors?.rating && <p className="mt-1 text-sm text-red-700">{s.fieldErrors.rating[0]}</p>}
          </fieldset>
          <Field label="Comentário (opcional)" name="review"><Textarea id={`review-${id}`} name="review" rows={2} maxLength={1000} /></Field>
          <SubmitButton variant="secondary" pendingText="Enviando…">Enviar avaliação</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

// ───── mentor

type Profile = { headline: string; bio: string | null; specialties: string[]; sessionMinutes: number; bufferMinutes: number; minNoticeHours: number; cancelHours: number; meetingUrl: string | null; highlights?: string[] };

export function ProfileForm({ p }: { p: Profile | null }) {
  return (
    <ActionForm action={A.saveProfileAction}>
      {(s) => (
        <>
          <Field label="Título profissional" name="headline" error={s?.fieldErrors?.headline}><Input id="headline" name="headline" defaultValue={p?.headline} maxLength={160} placeholder="Ex.: Bombeiro civil e instrutor de brigada há 15 anos" /></Field>
          <Field label="Apresentação" name="bio"><Textarea id="bio" name="bio" rows={4} defaultValue={p?.bio ?? ""} maxLength={5000} /></Field>
          <Field label="Especialidades" name="specialties" hint="Separe por vírgula."><Input id="specialties" name="specialties" defaultValue={p?.specialties.join(", ")} /></Field>
          <Field label="Destaques da página de venda (até 4)" name="highlights" hint="Um por linha, no formato Título: texto. Ex.: 15 anos de experiência: Atuação em indústria e construção civil."><Textarea id="highlights" name="highlights" rows={4} defaultValue={p?.highlights?.join("\n") ?? ""} maxLength={1200} /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Duração da sessão" name="sessionMinutes"><Select id="sessionMinutes" name="sessionMinutes" defaultValue={String(p?.sessionMinutes ?? 60)}>{[30, 45, 60, 90, 120].map((m) => <option key={m} value={m}>{m} min</option>)}</Select></Field>
            <Field label="Intervalo entre sessões (min)" name="bufferMinutes"><Input id="bufferMinutes" name="bufferMinutes" type="number" min={0} max={60} defaultValue={p?.bufferMinutes ?? 0} /></Field>
            <Field label="Antecedência mínima para agendar (h)" name="minNoticeHours"><Input id="minNoticeHours" name="minNoticeHours" type="number" min={0} max={168} defaultValue={p?.minNoticeHours ?? 12} /></Field>
            <Field label="Prazo de cancelamento pelo aluno (h)" name="cancelHours" hint="Dentro do prazo o crédito volta para o aluno."><Input id="cancelHours" name="cancelHours" type="number" min={0} max={168} defaultValue={p?.cancelHours ?? 24} /></Field>
          </div>
          <Field label="Link da sua sala de videoconferência" name="meetingUrl" error={s?.fieldErrors?.meetingUrl} hint="Sala fixa do Google Meet, Zoom ou Teams. Você pode trocar o link de cada sessão."><Input id="meetingUrl" name="meetingUrl" defaultValue={p?.meetingUrl ?? ""} placeholder="https://meet.google.com/…" /></Field>
          <SubmitButton>Salvar perfil</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

const DAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
type Row = { weekday: number; start: string; end: string };

export function AvailabilityEditor({ initial }: { initial: Row[] }) {
  const [rows, setRows] = useState<Row[]>(initial.length ? initial : [{ weekday: 1, start: "09:00", end: "12:00" }]);
  const set = (i: number, k: keyof Row, v: string) => setRows((r) => r.map((x, j) => (j === i ? { ...x, [k]: k === "weekday" ? Number(v) : v } : x)));
  return (
    <ActionForm action={A.saveAvailabilityAction}>
      {() => (
        <>
          <div className="space-y-2">
            {rows.map((r, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2">
                <label className="sr-only" htmlFor={`wd${i}`}>Dia</label>
                <Select id={`wd${i}`} name="weekday" value={r.weekday} onChange={(e) => set(i, "weekday", e.target.value)} className="w-24">{DAYS.map((d, k) => <option key={k} value={k}>{d}</option>)}</Select>
                <label className="sr-only" htmlFor={`st${i}`}>Início</label>
                <Input id={`st${i}`} name="start" type="time" step={900} value={r.start} onChange={(e) => set(i, "start", e.target.value)} className="w-32" />
                <span className="text-sm text-muted">até</span>
                <label className="sr-only" htmlFor={`en${i}`}>Fim</label>
                <Input id={`en${i}`} name="end" type="time" step={900} value={r.end} onChange={(e) => set(i, "end", e.target.value)} className="w-32" />
                <button type="button" onClick={() => setRows((x) => x.filter((_, j) => j !== i))} className="text-sm text-muted hover:text-red-600">Remover</button>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setRows((x) => [...x, { weekday: 1, start: "14:00", end: "18:00" }])} className="min-h-11 rounded-lg border border-line px-4 text-sm font-semibold hover:bg-surface-2">Adicionar janela</button>
            <SubmitButton>Salvar disponibilidade</SubmitButton>
          </div>
        </>
      )}
    </ActionForm>
  );
}

export function BlockForm() {
  return (
    <ActionForm action={A.addBlockAction} resetOnSuccess>
      {(s) => (
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
          <Field label="De" name="startsAt" error={s?.fieldErrors?.startsAt}><Input id="b-start" name="startsAt" type="datetime-local" required /></Field>
          <Field label="Até" name="endsAt" error={s?.fieldErrors?.endsAt}><Input id="b-end" name="endsAt" type="datetime-local" required /></Field>
          <Field label="Motivo" name="reason"><Input id="b-reason" name="reason" placeholder="Férias, curso…" /></Field>
          <SubmitButton variant="secondary">Bloquear</SubmitButton>
        </div>
      )}
    </ActionForm>
  );
}

export function PackageForm({ p }: { p?: { id: string; title: string; description: string | null; sessions: number; priceCents: number; validityDays: number | null } }) {
  return (
    <ActionForm action={A.savePackageAction} resetOnSuccess={!p}>
      {(s) => (
        <>
          {p && <Hidden v={{ id: p.id }} />}
          <Field label="Nome" name="title" error={s?.fieldErrors?.title}><Input id={`t-${p?.id ?? "n"}`} name="title" defaultValue={p?.title} placeholder="Ex.: Sessão individual, Pacote 4 sessões" /></Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Sessões" name="sessions" error={s?.fieldErrors?.sessions}><Input id={`s-${p?.id ?? "n"}`} name="sessions" type="number" min={1} defaultValue={p?.sessions ?? 1} /></Field>
            <Field label="Preço (R$)" name="price" error={s?.fieldErrors?.price}><Input id={`p-${p?.id ?? "n"}`} name="price" inputMode="decimal" defaultValue={p ? (p.priceCents / 100).toFixed(2).replace(".", ",") : ""} placeholder="0 = grátis" /></Field>
            <Field label="Validade (dias)" name="validityDays" error={s?.fieldErrors?.validityDays}><Input id={`v-${p?.id ?? "n"}`} name="validityDays" type="number" min={1} defaultValue={p?.validityDays ?? ""} placeholder="sem prazo" /></Field>
          </div>
          <Field label="Descrição" name="description"><Textarea id={`d-${p?.id ?? "n"}`} name="description" rows={2} defaultValue={p?.description ?? ""} /></Field>
          <SubmitButton>{p ? "Salvar pacote" : "Criar pacote"}</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function FinishForm({ id, notes }: { id: string; notes?: string | null }) {
  return (
    <ActionForm action={A.finishBookingAction}>
      {() => (
        <>
          <Hidden v={{ id }} />
          <Field label="Orientações e materiais para o aluno" name="mentorNotes"><Textarea id={`n-${id}`} name="mentorNotes" rows={3} defaultValue={notes ?? ""} /></Field>
          <div className="flex flex-wrap gap-2">
            <label className="flex items-center gap-2 text-sm"><input type="radio" name="status" value="COMPLETED" defaultChecked className="accent-[var(--brand)]" /> Realizada</label>
            <label className="flex items-center gap-2 text-sm"><input type="radio" name="status" value="NO_SHOW" className="accent-[var(--brand)]" /> Aluno não compareceu</label>
          </div>
          <SubmitButton variant="secondary">Registrar</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function LinkForm({ id, url }: { id: string; url: string | null }) {
  return (
    <ActionForm action={A.bookingLinkAction}>
      {() => (
        <div className="flex flex-wrap items-end gap-2">
          <Hidden v={{ id }} />
          <div className="min-w-0 flex-1"><Field label="Link desta sessão" name="meetingUrl"><Input id={`l-${id}`} name="meetingUrl" defaultValue={url ?? ""} placeholder="https://…" /></Field></div>
          <SubmitButton variant="secondary">Salvar link</SubmitButton>
        </div>
      )}
    </ActionForm>
  );
}

export function GoalForm({ studentId }: { studentId: string }) {
  return (
    <ActionForm action={A.addGoalAction} resetOnSuccess>
      {(s) => (
        <div className="grid gap-2 sm:grid-cols-[1fr_10rem_auto] sm:items-end">
          <Hidden v={{ studentId }} />
          <Field label="Nova meta" name="title" error={s?.fieldErrors?.title}><Input id={`g-${studentId}`} name="title" placeholder="Ex.: concluir a trilha de primeiros socorros" /></Field>
          <Field label="Prazo" name="dueAt"><Input id={`gd-${studentId}`} name="dueAt" type="date" /></Field>
          <SubmitButton variant="secondary">Adicionar</SubmitButton>
        </div>
      )}
    </ActionForm>
  );
}

type GroupV = { id: string; title: string; description: string | null; capacity: number; priceCents: number; meetingUrl: string | null; minAttendancePercent: number };

export function GroupForm({ g }: { g?: GroupV }) {
  return (
    <ActionForm action={A.saveGroupAction}>
      {(s) => (
        <>
          {g && <Hidden v={{ id: g.id }} />}
          <Field label="Nome do grupo" name="title" error={s?.fieldErrors?.title}><Input id="g-title" name="title" defaultValue={g?.title} /></Field>
          <Field label="Descrição e cronograma" name="description"><Textarea id="g-desc" name="description" rows={3} defaultValue={g?.description ?? ""} /></Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Vagas" name="capacity" error={s?.fieldErrors?.capacity}><Input id="g-cap" name="capacity" type="number" min={2} defaultValue={g?.capacity ?? 20} /></Field>
            <Field label="Preço (R$)" name="price" error={s?.fieldErrors?.price}><Input id="g-price" name="price" inputMode="decimal" defaultValue={g ? (g.priceCents / 100).toFixed(2).replace(".", ",") : ""} placeholder="0 = grátis" /></Field>
            <Field label="Frequência mínima (%)" name="minAttendancePercent"><Input id="g-att" name="minAttendancePercent" type="number" min={0} max={100} defaultValue={g?.minAttendancePercent ?? 75} /></Field>
          </div>
          <Field label="Link padrão da sala" name="meetingUrl" error={s?.fieldErrors?.meetingUrl}><Input id="g-url" name="meetingUrl" defaultValue={g?.meetingUrl ?? ""} placeholder="https://…" /></Field>
          <SubmitButton>{g ? "Salvar grupo" : "Criar grupo"}</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function GroupStatusButtons({ id, status }: { id: string; status: string }) {
  const next: Record<string, [string, string][]> = {
    DRAFT: [["OPEN", "Abrir inscrições"]],
    OPEN: [["CLOSED", "Encerrar inscrições"], ["DRAFT", "Voltar para rascunho"]],
    CLOSED: [["OPEN", "Reabrir inscrições"], ["FINISHED", "Encerrar grupo"]],
    FINISHED: [],
  };
  return (
    <div className="flex flex-wrap gap-2">
      {next[status]?.map(([st, label]) => (
        <ActionForm key={st} action={A.groupStatusFormAction}>{() => <><Hidden v={{ id, status: st }} /><SubmitButton variant={st === "OPEN" ? "primary" : "secondary"}>{label}</SubmitButton></>}</ActionForm>
      ))}
    </div>
  );
}

export function SessionForm({ groupId }: { groupId: string }) {
  return (
    <ActionForm action={A.addGroupSessionAction} resetOnSuccess>
      {(s) => (
        <>
          <Hidden v={{ groupId }} />
          <Field label="Título do encontro" name="title" error={s?.fieldErrors?.title}><Input id="s-title" name="title" placeholder="Ex.: Encontro 1 — Diagnóstico de carreira" /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Início" name="startsAt"><Input id="s-start" name="startsAt" type="datetime-local" required /></Field>
            <Field label="Duração (min)" name="minutes"><Input id="s-min" name="minutes" type="number" min={15} max={480} defaultValue={60} /></Field>
          </div>
          <Field label="Link da sala (opcional)" name="meetingUrl" hint="Vazio = link padrão do grupo."><Input id="s-url" name="meetingUrl" /></Field>
          <SubmitButton variant="secondary">Agendar encontro</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function SessionUpdateForm({ groupId, s }: { groupId: string; s: { id: string; recordingUrl: string | null; materials: string | null; meetingUrl: string | null } }) {
  return (
    <ActionForm action={A.updateGroupSessionAction}>
      {() => (
        <>
          <Hidden v={{ groupId, sessionId: s.id }} />
          <Field label="Link da sala" name="meetingUrl"><Input id={`mu-${s.id}`} name="meetingUrl" defaultValue={s.meetingUrl ?? ""} /></Field>
          <Field label="Gravação autorizada (link)" name="recordingUrl"><Input id={`ru-${s.id}`} name="recordingUrl" defaultValue={s.recordingUrl ?? ""} /></Field>
          <Field label="Materiais e orientações" name="materials"><Textarea id={`ma-${s.id}`} name="materials" rows={2} defaultValue={s.materials ?? ""} /></Field>
          <SubmitButton variant="secondary">Salvar encontro</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function AttendanceForm({ groupId, sessionId, members }: { groupId: string; sessionId: string; members: { userId: string; name: string; present: boolean }[] }) {
  return (
    <ActionForm action={A.attendanceAction}>
      {() => (
        <>
          <Hidden v={{ groupId, sessionId }} />
          <div className="grid gap-1 sm:grid-cols-2">
            {members.map((m) => (
              <label key={m.userId} className="flex items-center gap-2 text-sm"><input type="checkbox" name="present" value={m.userId} defaultChecked={m.present} className="size-4 accent-[var(--brand)]" /> {m.name}</label>
            ))}
          </div>
          <SubmitButton variant="secondary">Salvar presença</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function JoinGroup({ groupId, priceCents }: { groupId: string; priceCents: number }) {
  return priceCents > 0 ? (
    <ActionForm action={addToCartAction}>{() => <><Hidden v={{ groupId, back: `/mentorias/grupos/${groupId}`, go: "cart" }} /><SubmitButton pendingText="Adicionando…">Garantir minha vaga</SubmitButton></>}</ActionForm>
  ) : (
    <ActionForm action={A.joinGroupAction}>{() => <><Hidden v={{ groupId }} /><SubmitButton pendingText="Entrando…">Participar gratuitamente</SubmitButton></>}</ActionForm>
  );
}

export function PostForm({ groupId, parentId, mentor }: { groupId: string; parentId?: string; mentor?: boolean }) {
  return (
    <ActionForm action={A.postAction} resetOnSuccess>
      {(s) => (
        <>
          <Hidden v={{ groupId, ...(parentId ? { parentId } : {}) }} />
          <label className="sr-only" htmlFor={`body-${parentId ?? "root"}`}>{parentId ? "Responder" : "Mensagem"}</label>
          <Textarea id={`body-${parentId ?? "root"}`} name="body" rows={parentId ? 2 : 3} maxLength={5000} placeholder={parentId ? "Escreva uma resposta…" : "Compartilhe algo ou faça uma pergunta ao grupo…"} />
          {s?.fieldErrors?.body && <p className="text-sm text-red-700">{s.fieldErrors.body[0]}</p>}
          <div className="flex flex-wrap items-center gap-3">
            {!parentId && (
              <Select name="kind" defaultValue="POST" className="w-48" aria-label="Tipo">
                <option value="POST">Publicação</option>
                <option value="QUESTION">Pergunta</option>
                {mentor && <option value="ANNOUNCEMENT">Comunicado (avisa por e-mail)</option>}
              </Select>
            )}
            <SubmitButton variant={parentId ? "secondary" : "primary"} pendingText="Enviando…">{parentId ? "Responder" : "Publicar"}</SubmitButton>
          </div>
        </>
      )}
    </ActionForm>
  );
}
