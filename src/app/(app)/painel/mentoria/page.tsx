import Link from "next/link";
import { requirePermission } from "@/lib/auth/current";
import { availableSlots, companyTz, getMyMentorProfile, MENTOR_STATUS } from "@/server/mentorship/mentors";
import { BOOKING_STATUS, mentorAgenda } from "@/server/mentorship/bookings";
import { slotViews, tzFormat } from "@/server/mentorship/view";
import { Alert, Badge, ButtonLink, Card, EmptyState, PageHeader } from "@/components/ui";
import { CancelForm, FinishForm, LinkForm, RescheduleForm } from "@/components/mentorship-forms";
import { MentorTabs } from "./tabs";

export const metadata = { title: "Minha mentoria" };

export default async function MentorAgendaPage({ searchParams }: { searchParams: Promise<{ remarcar?: string; remarcada?: string }> }) {
  const ctx = await requirePermission("mentorships.manage_own");
  const sp = await searchParams;
  const profile = await getMyMentorProfile(ctx);
  if (!profile) {
    return (
      <>
        <PageHeader title="Minha mentoria" />
        <EmptyState title="Você ainda não tem perfil de mentor">
          <p className="mb-3">Cadastre sua apresentação, a duração das sessões e seus horários para começar a receber agendamentos.</p>
          <ButtonLink href="/painel/mentoria/perfil">Criar perfil de mentor</ButtonLink>
        </EmptyState>
      </>
    );
  }
  const [agenda, tz] = await Promise.all([mentorAgenda(ctx), companyTz(profile.companyId)]);
  const t = tzFormat(tz);
  const resched = sp.remarcar ? agenda.upcoming.find((b) => b.id === sp.remarcar) : null;
  const slots = resched ? slotViews(await availableSlots(profile.id, 30), tz) : [];

  return (
    <>
      <PageHeader title="Minha mentoria" description={`Horários no fuso ${tz.replace("_", " ")}.`}
        actions={<><span className="self-center"><Badge tone={profile.status === "ACTIVE" ? "green" : "amber"}>{MENTOR_STATUS[profile.status]}</Badge></span><ButtonLink href={`/mentorias/${profile.id}`} variant="secondary">Ver como aluno</ButtonLink></>} />
      <section className="mb-5 rounded-2xl bg-gradient-to-br from-zinc-950 to-orange-950 p-6 text-white"><p className="text-xs font-bold uppercase tracking-widest text-orange-300">Estúdio do mentor</p><h2 className="mt-2 text-2xl font-bold">Sua agenda de atendimentos</h2><div className="mt-5 grid grid-cols-3 gap-3">{[{label:"Agendadas",value:agenda.upcoming.length},{label:"A registrar",value:agenda.toRecord.length},{label:"Histórico",value:agenda.past.length}].map(k=><div key={k.label} className="rounded-xl bg-white/10 p-3"><p className="text-xs text-zinc-300">{k.label}</p><p className="mt-1 text-2xl font-bold">{k.value}</p></div>)}</div></section>
      <MentorTabs active="/painel/mentoria" />
      {profile.status === "PENDING" && <div className="mb-4"><Alert>Seu perfil aguarda aprovação da administração. Enquanto isso, ele não aparece para os alunos.</Alert></div>}
      {profile.status === "INACTIVE" && <div className="mb-4"><Alert tone="error">Seu perfil de mentor está desativado. Fale com a administração.</Alert></div>}
      {sp.remarcada && <div className="mb-4"><Alert tone="success">Sessão reagendada. O aluno foi avisado por e-mail.</Alert></div>}

      {resched && (
        <Card className="mb-4 space-y-3">
          <h2 className="text-lg font-semibold">Reagendar sessão de {resched.student.name}</h2>
          <p className="text-sm text-muted">Atual: {t.dt(resched.startsAt)} · {resched.topic}</p>
          {slots.length ? <RescheduleForm id={resched.id} slots={slots} back="mentor" /> : <Alert>Não há horários livres. Ajuste sua disponibilidade.</Alert>}
          <Link href="/painel/mentoria" className="text-sm text-muted hover:underline">Voltar</Link>
        </Card>
      )}

      {agenda.toRecord.length > 0 && (
        <Card className="mb-4 space-y-3">
          <h2 className="text-lg font-semibold">Registrar sessões realizadas</h2>
          {agenda.toRecord.map((b) => (
            <div key={b.id} className="space-y-2 rounded-lg border border-line p-3">
              <p className="font-semibold">{t.dt(b.startsAt)} · {b.student.name}</p>
              <p className="text-sm text-muted">{b.topic}</p>
              <FinishForm id={b.id} />
            </div>
          ))}
        </Card>
      )}

      <Card className="mb-4 space-y-3">
        <h2 className="text-lg font-semibold">Próximas sessões</h2>
        {agenda.upcoming.length === 0 ? <p className="text-sm text-muted">Nenhuma sessão agendada.</p> : agenda.upcoming.map((b) => (
          <div key={b.id} className="space-y-2 rounded-lg border border-line p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-semibold">{t.dt(b.startsAt)} – {t.time(b.endsAt)}</p>
                <p className="text-sm">{b.student.name} · {b.topic}</p>
                {b.questions && <p className="mt-1 whitespace-pre-line text-sm text-muted">{b.questions}</p>}
              </div>
              {(b.meetingUrl ?? profile.meetingUrl) && <ButtonLink href={(b.meetingUrl ?? profile.meetingUrl)!} target="_blank" rel="noopener noreferrer">Abrir sala</ButtonLink>}
            </div>
            <details className="text-sm">
              <summary className="cursor-pointer text-muted">Link, reagendar ou cancelar</summary>
              <div className="mt-2 space-y-3">
                <LinkForm id={b.id} url={b.meetingUrl} />
                <Link href={`/painel/mentoria?remarcar=${b.id}`} className="text-brand hover:underline">Reagendar</Link>
                <CancelForm id={b.id} needReason warn="Cancelar esta sessão? O aluno recebe o crédito de volta e é avisado por e-mail." />
              </div>
            </details>
          </div>
        ))}
      </Card>

      <Card className="space-y-2">
        <h2 className="text-lg font-semibold">Últimos 60 dias</h2>
        {agenda.past.length === 0 ? <p className="text-sm text-muted">Sem histórico.</p> : agenda.past.map((b) => (
          <div key={b.id} className="flex flex-wrap items-center gap-2 border-b border-line py-2 text-sm last:border-0">
            <span>{t.dt(b.startsAt)}</span>
            <Badge tone={b.status === "COMPLETED" ? "green" : b.status === "NO_SHOW" ? "amber" : "gray"}>{BOOKING_STATUS[b.status]}</Badge>
            <span className="text-muted">{b.student.name} · {b.topic}</span>
            {b.rating && <span>{"★".repeat(b.rating)}</span>}
          </div>
        ))}
      </Card>
    </>
  );
}
