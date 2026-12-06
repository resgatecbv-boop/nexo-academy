import Link from "next/link";
import { requirePermission } from "@/lib/auth/current";
import { companyTz, meetingProvider } from "@/server/mentorship/mentors";
import { BOOKING_STATUS, myBookings, myCredits, myGoals } from "@/server/mentorship/bookings";
import { myGroups } from "@/server/mentorship/groups";
import { hoursUntil, tzFormat } from "@/server/mentorship/view";
import { toggleGoalAction } from "@/app/actions/mentorship";
import { Alert, Badge, ButtonLink, Card, EmptyState, PageHeader } from "@/components/ui";
import { CancelForm, RateForm } from "@/components/mentorship-forms";

export const metadata = { title: "Minhas mentorias" };

const tone = { CONFIRMED: "green", COMPLETED: "brand", CANCELLED: "gray", NO_SHOW: "amber" } as const;

async function data(ctx: Awaited<ReturnType<typeof requirePermission>>) {
  const [bookings, credits, goals, groups, tz] = await Promise.all([myBookings(ctx), myCredits(ctx), myGoals(ctx), myGroups(ctx), companyTz(ctx.companyId!)]);
  const now = Date.now();
  const upcoming = bookings.upcoming.map((b) => ({ ...b, inTime: hoursUntil(b.startsAt, now) >= b.mentor.cancelHours, started: b.startsAt.getTime() <= now, link: b.meetingUrl ?? b.mentor.meetingUrl }));
  return { upcoming, past: bookings.past, credits, goals, groups, tz };
}

export default async function MinhasMentoriasPage({ searchParams }: { searchParams: Promise<{ agendada?: string; remarcada?: string }> }) {
  const ctx = await requirePermission("learning.self");
  const sp = await searchParams;
  const { upcoming, past, credits, goals, groups, tz } = await data(ctx);
  const t = tzFormat(tz);
  return (
    <>
      <PageHeader title="Minhas mentorias" description={`Horários no fuso ${tz.replace("_", " ")}.`} actions={<ButtonLink href="/mentorias" variant="secondary">Encontrar mentores</ButtonLink>} />
      {sp.agendada && <div className="mb-4"><Alert tone="success">Sessão agendada. Enviamos a confirmação por e-mail com o convite para a sua agenda.</Alert></div>}
      {sp.remarcada && <div className="mb-4"><Alert tone="success">Sessão reagendada. O mentor foi avisado.</Alert></div>}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-4">
          <Card className="space-y-3">
            <h2 className="text-lg font-semibold">Próximas sessões</h2>
            {upcoming.length === 0 ? <p className="text-sm text-muted">Nenhuma sessão agendada.</p> : upcoming.map((b) => (
              <div key={b.id} className="space-y-2 rounded-lg border border-line p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">{t.dt(b.startsAt)} – {t.time(b.endsAt)}</p>
                    <p className="text-sm">{b.topic} · com <Link href={`/mentorias/${b.mentorId}`} className="text-brand hover:underline">{b.mentor.user.name}</Link></p>
                  </div>
                  {b.link ? <ButtonLink href={b.link} target="_blank" rel="noopener noreferrer">Entrar na sala{meetingProvider(b.link) ? ` (${meetingProvider(b.link)})` : ""}</ButtonLink> : <Badge tone="amber">O mentor enviará o link</Badge>}
                </div>
                {!b.started && (
                  <details className="text-sm">
                    <summary className="cursor-pointer text-muted">Reagendar ou cancelar</summary>
                    <div className="mt-2 space-y-3">
                      {b.inTime ? <Link href={`/mentorias/${b.mentorId}?remarcar=${b.id}`} className="text-brand hover:underline">Escolher outro horário</Link>
                        : <p className="text-muted">Faltam menos de {b.mentor.cancelHours} h: não é mais possível reagendar, e o cancelamento não devolve o crédito.</p>}
                      <CancelForm id={b.id} warn={b.inTime ? "Cancelar esta sessão? O crédito volta para você." : "Cancelar esta sessão? Como faltam menos horas que o prazo do mentor, o crédito NÃO será devolvido."} />
                    </div>
                  </details>
                )}
              </div>
            ))}
          </Card>

          <Card className="space-y-3">
            <h2 className="text-lg font-semibold">Histórico</h2>
            {past.length === 0 ? <p className="text-sm text-muted">Suas sessões realizadas aparecem aqui, com as orientações do mentor.</p> : past.map((b) => (
              <div key={b.id} className="space-y-2 border-b border-line pb-3 last:border-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{t.dt(b.startsAt)}</span>
                  <Badge tone={tone[b.status]}>{BOOKING_STATUS[b.status]}</Badge>
                  <span className="text-sm text-muted">{b.mentor.user.name} · {b.topic}</span>
                </div>
                {b.status === "CANCELLED" && <p className="text-sm text-muted">{b.cancelReason ? `Motivo: ${b.cancelReason}. ` : ""}{b.creditReturned ? "Crédito devolvido." : "Crédito consumido."}</p>}
                {b.mentorNotes && <div className="rounded-lg bg-surface-2 p-3 text-sm"><p className="mb-1 font-semibold">Orientações do mentor</p><p className="whitespace-pre-line">{b.mentorNotes}</p></div>}
                {b.status === "COMPLETED" && (b.rating ? <p className="text-sm">Sua avaliação: {"★".repeat(b.rating)}{b.review ? ` · ${b.review}` : ""}</p> : <RateForm id={b.id} />)}
              </div>
            ))}
          </Card>
        </div>

        <div className="space-y-4">
          <Card className="space-y-2">
            <h2 className="text-lg font-semibold">Créditos</h2>
            {credits.length === 0 ? <p className="text-sm text-muted">Sem créditos disponíveis.</p> : credits.map((c) => (
              <div key={c.id} className="flex items-center justify-between gap-2 text-sm">
                <span><Link href={`/mentorias/${c.mentorId}`} className="text-brand hover:underline">{c.mentor.user.name}</Link>{c.expiresAt && <span className="text-muted"> · até {t.date(c.expiresAt)}</span>}</span>
                <Badge tone="green">{c.remaining} {c.remaining === 1 ? "sessão" : "sessões"}</Badge>
              </div>
            ))}
          </Card>
          <Card className="space-y-2">
            <h2 className="text-lg font-semibold">Plano de desenvolvimento</h2>
            {goals.length === 0 ? <p className="text-sm text-muted">Metas definidas pelos seus mentores aparecem aqui.</p> : goals.map((g) => (
              <form key={g.id} action={toggleGoalAction} className="flex items-start gap-2 text-sm">
                <input type="hidden" name="id" value={g.id} />
                <button className="mt-0.5 size-5 shrink-0 rounded border border-line text-xs leading-none" aria-label={g.done ? "Marcar como pendente" : "Marcar como concluída"}>{g.done ? "✓" : ""}</button>
                <span className={g.done ? "text-muted line-through" : ""}>{g.title}{g.dueAt && <span className="text-muted"> · até {t.date(g.dueAt)}</span>}<span className="block text-xs text-muted">{g.mentor.user.name}</span></span>
              </form>
            ))}
          </Card>
          <Card className="space-y-2">
            <h2 className="text-lg font-semibold">Meus grupos</h2>
            {groups.length === 0 ? <p className="text-sm text-muted">Você não participa de grupos.</p> : groups.map(({ group: g }) => (
              <div key={g.id} className="text-sm">
                <Link href={`/mentorias/grupos/${g.id}`} className="font-medium text-brand hover:underline">{g.title}</Link>
                <p className="text-muted">{g.mentor.user.name}{g.sessions[0] ? ` · próximo: ${t.dt(g.sessions[0].startsAt)}` : ""}</p>
              </div>
            ))}
          </Card>
          {!credits.length && !upcoming.length && !past.length && <EmptyState title="Comece pela vitrine de mentores"><Link href="/mentorias" className="text-brand hover:underline">Ver mentores</Link></EmptyState>}
        </div>
      </div>
    </>
  );
}
