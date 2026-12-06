import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth/current";
import { availableSlots, companyTz, getMentor, meetingProvider } from "@/server/mentorship/mentors";
import { myBookings, myCredits } from "@/server/mentorship/bookings";
import { slotViews, tzFormat } from "@/server/mentorship/view";
import { formatCurrency, formatDate } from "@/lib/format";
import { AppError } from "@/lib/errors";
import { Alert, Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { BookForm, BuyPackage, RescheduleForm } from "@/components/mentorship-forms";

export const metadata = { title: "Mentor" };

async function load(ctx: Awaited<ReturnType<typeof requirePermission>>, id: string) {
  try { return await getMentor(ctx, id); } catch (e) { if (e instanceof AppError) notFound(); throw e; }
}

export default async function MentorPage({ params, searchParams }: { params: Promise<{ mentorId: string }>; searchParams: Promise<{ remarcar?: string }> }) {
  const ctx = await requirePermission("learning.self");
  const { mentorId } = await params;
  const sp = await searchParams;
  const m = await load(ctx, mentorId);
  const [credits, slots, tz, bookings] = await Promise.all([myCredits(ctx, m.id), availableSlots(m.id, 21), companyTz(m.companyId), sp.remarcar ? myBookings(ctx) : null]);
  const t = tzFormat(tz);
  const views = slotViews(slots, tz);
  const remaining = credits.reduce((s, c) => s + c.remaining, 0);
  const own = m.userId === ctx.userId;
  const resched = sp.remarcar ? bookings?.upcoming.find((b) => b.id === sp.remarcar && b.mentorId === m.id) : null;
  const provider = meetingProvider(m.meetingUrl);

  return (
    <>
      <PageHeader title={m.user.name} description={m.headline} actions={<Link href="/mentorias" className="text-sm text-brand hover:underline">← Mentorias</Link>} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-4">
          <Card className="space-y-3">
            <div className="flex flex-wrap gap-2 text-sm text-muted">
              <span>{m.ratingCount > 0 ? `★ ${m.ratingAvg!.toFixed(1)} em ${m.ratingCount} ${m.ratingCount === 1 ? "avaliação" : "avaliações"}` : "Ainda sem avaliações"}</span>
              <span>· {m.sessionsDone} {m.sessionsDone === 1 ? "sessão" : "sessões"} realizada{m.sessionsDone === 1 ? "" : "s"}</span>
              <span>· {m.sessionMinutes} min por sessão</span>
              {provider && <span>· {provider}</span>}
            </div>
            {m.specialties.length > 0 && <div className="flex flex-wrap gap-1">{m.specialties.map((s) => <Badge key={s}>{s}</Badge>)}</div>}
            {m.bio && <p className="whitespace-pre-line text-sm leading-relaxed">{m.bio}</p>}
            <p className="text-xs text-muted">Cancelamentos e reagendamentos pelo aluno até {m.cancelHours} h antes da sessão devolvem o crédito. Horários exibidos no fuso {tz.replace("_", " ")}.</p>
          </Card>

          {resched ? (
            <Card className="space-y-3">
              <h2 className="text-lg font-semibold">Escolha o novo horário</h2>
              <p className="text-sm text-muted">Sessão atual: {t.dt(resched.startsAt)} · {resched.topic}</p>
              {views.length ? <RescheduleForm id={sp.remarcar!} slots={views}  /> : <Alert>Não há horários livres nas próximas semanas.</Alert>}
            </Card>
          ) : own ? (
            <Alert>Este é o seu perfil de mentor, como os alunos o veem. {m.status !== "ACTIVE" && "Ele aparece para os alunos depois da aprovação da administração."}</Alert>
          ) : (
            <Card className="space-y-3">
              <h2 className="text-lg font-semibold">Agendar sessão</h2>
              {remaining > 0 ? (
                <>
                  <p className="text-sm text-muted">Você tem {remaining} {remaining === 1 ? "sessão disponível" : "sessões disponíveis"} com este mentor.</p>
                  {views.length ? <BookForm mentorId={m.id} slots={views} /> : <Alert>O mentor não tem horários livres nas próximas três semanas. Volte em breve.</Alert>}
                </>
              ) : (
                <p className="text-sm text-muted">Para agendar, escolha um dos pacotes ao lado. {views.length > 0 && `Há ${views.length} horários livres nas próximas três semanas.`}</p>
              )}
            </Card>
          )}

          <Card className="space-y-3">
            <h2 className="text-lg font-semibold">Avaliações</h2>
            {m.reviews.length === 0 ? <p className="text-sm text-muted">As avaliações aparecem depois das primeiras sessões realizadas.</p> : (
              <ul className="divide-y divide-line">
                {m.reviews.map((r, i) => (
                  <li key={i} className="py-2 text-sm">
                    <span className="font-semibold">{"★".repeat(r.rating!)}{"☆".repeat(5 - r.rating!)}</span> <span className="text-muted">{r.student} · {formatDate(r.ratedAt)}</span>
                    {r.review && <p className="mt-1">{r.review}</p>}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-4">
          <Card className="space-y-3">
            <h2 className="text-lg font-semibold">Pacotes</h2>
            {m.packages.length === 0 ? <p className="text-sm text-muted">Nenhum pacote disponível.</p> : m.packages.map((p) => (
              <div key={p.id} className="space-y-2 rounded-lg border border-line p-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">{p.title}</p>
                    <p className="text-xs text-muted">{p.sessions} {p.sessions === 1 ? "sessão" : "sessões"}{p.validityDays ? ` · válido por ${p.validityDays} dias` : ""}</p>
                  </div>
                  <span className="font-semibold">{p.priceCents === 0 ? "Grátis" : formatCurrency(p.priceCents)}</span>
                </div>
                {p.description && <p className="text-sm text-muted">{p.description}</p>}
                {!own && <BuyPackage pkg={p.id} mentorId={m.id} free={p.priceCents === 0} />}
              </div>
            ))}
          </Card>
          {credits.length > 0 && (
            <Card className="space-y-2">
              <h2 className="text-lg font-semibold">Seus créditos</h2>
              {credits.map((c) => (
                <p key={c.id} className="text-sm">{c.remaining} de {c.total} · {c.package?.title ?? "Pacote"}{c.expiresAt && <span className="text-muted"> · vence em {t.date(c.expiresAt)}</span>}</p>
              ))}
            </Card>
          )}
          {m.groups.length > 0 && (
            <Card className="space-y-2">
              <h2 className="text-lg font-semibold">Grupos deste mentor</h2>
              {m.groups.map((g) => <Link key={g.id} href={`/mentorias/grupos/${g.id}`} className="block text-sm text-brand hover:underline">{g.title}</Link>)}
            </Card>
          )}
          {!m.packages.length && !credits.length && <EmptyState title="Sem pacotes no momento" />}
        </div>
      </div>
    </>
  );
}
