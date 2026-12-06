/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePermission } from "@/lib/auth/current";
import { availableSlots, companyTz, getMentor, meetingProvider } from "@/server/mentorship/mentors";
import { myBookings, myCredits } from "@/server/mentorship/bookings";
import { slotViews, tzFormat } from "@/server/mentorship/view";
import { formatCurrency, formatDate } from "@/lib/format";
import { AppError } from "@/lib/errors";
import { Alert, Card, EmptyState } from "@/components/ui";
import { salesConfig } from "@/server/branding";
import { imageUrl } from "@/server/sales-images";
import { AccentLink, HighlightCircle, NeonTitle, OfferCard, SalesHero, SalesPrice, SalesTheme, Stars, WhatsAppButton, splitHighlight, whatsappLink } from "@/components/sales";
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
  const [credits, slots, tz, bookings, cfg] = await Promise.all([myCredits(ctx, m.id), availableSlots(m.id, 21), companyTz(m.companyId), sp.remarcar ? myBookings(ctx) : null, salesConfig(m.companyId)]);
  const t = tzFormat(tz);
  const views = slotViews(slots, tz);
  const remaining = credits.reduce((s, c) => s + c.remaining, 0);
  const own = m.userId === ctx.userId;
  const resched = sp.remarcar ? bookings?.upcoming.find((b) => b.id === sp.remarcar && b.mentorId === m.id) : null;
  const provider = meetingProvider(m.meetingUrl);

  const cover = imageUrl("mentor-capa", m.id, m.coverKey, m.imageVersion);
  const photo = imageUrl("mentor-foto", m.id, m.photoKey, m.imageVersion);
  const wa = whatsappLink(cfg, `a mentoria com ${m.user.name}`);
  const from = m.packages[0];
  const highlights = m.highlights.length ? m.highlights.slice(0, 4).map(splitHighlight) : [
    { title: m.ratingCount > 0 ? `★ ${m.ratingAvg!.toFixed(1)} de 5` : "Mentoria individual", text: m.ratingCount > 0 ? `${m.ratingCount} ${m.ratingCount === 1 ? "avaliação" : "avaliações"} de alunos.` : "Encontros ao vivo, só você e o mentor." },
    { title: `${m.sessionsDone} ${m.sessionsDone === 1 ? "sessão realizada" : "sessões realizadas"}`, text: "Acompanhamento com metas e orientações após cada encontro." },
    { title: `${m.sessionMinutes} min por sessão`, text: provider ? `Ao vivo pelo ${provider}.` : "Ao vivo, por videoconferência." },
    { title: "Remarcação flexível", text: `Até ${m.cancelHours} h antes, sem perder o crédito.` },
  ];
  const icons = ["shield", "fire", "heart", "clock"];

  return (
    <SalesTheme cfg={cfg} bleed>
      <SalesHero
        image={cover}
        eyebrow={m.specialties[0] ?? "Mentoria"}
        title={m.headline}
        avatar={<span className="mb-1 flex items-center gap-3">
          {photo ? <img src={photo} alt={`Foto de ${m.user.name}`} className="size-14 rounded-full border-2 border-brand object-cover" />
            : <span className="grid size-14 place-items-center rounded-full border-2 border-brand bg-black/50 text-xl font-bold text-white">{m.user.name.slice(0, 1)}</span>}
          <span><span className="block text-base font-extrabold text-white">{m.user.name}</span>
            <span className="text-xs text-white/75">{m.ratingCount > 0 ? `★ ${m.ratingAvg!.toFixed(1)} (${m.ratingCount}) · ` : ""}{m.sessionMinutes} min por sessão</span></span>
        </span>}
        price={from && (from.priceCents === 0 ? <p className="text-lg font-extrabold text-brand">Primeira sessão grátis</p> : <p className="text-lg font-extrabold text-white">a partir de {formatCurrency(from.priceCents)}</p>)}
        offerEnd={cfg.offerEndsAt} offerLabel={cfg.offerLabel}
        actions={<>
          <a href="#pacotes" className="inline-flex min-h-11 items-center rounded-lg bg-brand px-4 text-sm font-bold text-brand-fg hover:brightness-110">Ver pacotes</a>
          <WhatsAppButton href={wa} />
        </>}
      />

      <div className="mx-auto max-w-6xl space-y-12 px-5 pb-10">
        <Link href="/mentorias" className="text-sm font-semibold text-brand hover:underline">← Todas as mentorias</Link>

        <section className="grid gap-10 lg:grid-cols-2 lg:items-center">
          <div>
            <NeonTitle>Mentoria com {m.user.name}</NeonTitle>
            {m.bio && <p className="mt-4 whitespace-pre-line text-sm leading-relaxed text-white/85">{m.bio}</p>}
            {m.specialties.length > 0 && <div className="mt-4 flex flex-wrap gap-1.5">{m.specialties.map((s) => <span key={s} className="rounded-full border border-brand/40 bg-brand-soft px-2.5 py-1 text-xs font-semibold text-brand">{s}</span>)}</div>}
            <a href="#pacotes" className="mt-6 inline-flex min-h-11 items-center rounded-lg bg-brand px-5 text-sm font-bold text-brand-fg">Conheça os pacotes</a>
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-8">
            {highlights.map((h, i) => <HighlightCircle key={h.title} title={h.title} text={h.text} icon={icons[i]} />)}
          </div>
        </section>

        {resched ? (
          <Card className="space-y-3">
            <h2 className="text-lg font-bold">Escolha o novo horário</h2>
            <p className="text-sm text-muted">Sessão atual: {t.dt(resched.startsAt)} · {resched.topic}</p>
            {views.length ? <RescheduleForm id={sp.remarcar!} slots={views}  /> : <Alert>Não há horários livres nas próximas semanas.</Alert>}
          </Card>
        ) : own ? (
          <Alert>Este é o seu perfil de mentor, como os alunos o veem. {m.status !== "ACTIVE" && "Ele aparece para os alunos depois da aprovação da administração."}</Alert>
        ) : remaining > 0 ? (
          <Card className="space-y-3" id="agendar">
            <h2 className="text-lg font-bold">Agendar sessão</h2>
            <p className="text-sm text-muted">Você tem {remaining} {remaining === 1 ? "sessão disponível" : "sessões disponíveis"} com este mentor.</p>
            {views.length ? <BookForm mentorId={m.id} slots={views} /> : <Alert>O mentor não tem horários livres nas próximas três semanas. Volte em breve.</Alert>}
          </Card>
        ) : null}

        <section id="pacotes" className="scroll-mt-20">
          <NeonTitle>Escolha seu pacote</NeonTitle>
          <p className="mt-2 text-sm text-white/75">{views.length > 0 ? `${views.length} horários livres nas próximas três semanas. ` : ""}Pagamento por Pix ou cartão; você agenda logo após a confirmação.</p>
          {m.packages.length === 0 ? <div className="mt-4"><EmptyState title="Sem pacotes no momento" /></div> : (
            <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {m.packages.map((p) => (
                <OfferCard key={p.id}
                  image={imageUrl("pacote", p.id, p.coverKey, p.coverVersion) ?? cover}
                  kicker={<span className="mb-3 rounded-full bg-brand px-2.5 py-0.5 text-xs font-bold text-brand-fg">{p.sessions} {p.sessions === 1 ? "sessão" : "sessões"}{p.validityDays ? ` · ${p.validityDays} dias` : ""}</span>}
                  title={p.title} text={p.description}
                  price={<SalesPrice price={p.priceCents} />}
                  offerEnd={cfg.offerEndsAt} offerLabel={cfg.offerLabel}
                  actions={own ? null : <>
                    <BuyPackage pkg={p.id} mentorId={m.id} free={p.priceCents === 0} />
                    <WhatsAppButton href={whatsappLink(cfg, `o pacote "${p.title}" com ${m.user.name}`)} />
                  </>}
                />
              ))}
            </div>
          )}
        </section>

        {credits.length > 0 && (
          <Card className="space-y-2">
            <h2 className="text-lg font-bold">Seus créditos</h2>
            {credits.map((c) => (
              <p key={c.id} className="text-sm">{c.remaining} de {c.total} · {c.package?.title ?? "Pacote"}{c.expiresAt && <span className="text-muted"> · vence em {t.date(c.expiresAt)}</span>}</p>
            ))}
          </Card>
        )}

        <section>
          <NeonTitle>O que dizem os alunos</NeonTitle>
          {m.reviews.length === 0 ? <p className="mt-3 text-sm text-muted">As avaliações aparecem depois das primeiras sessões realizadas.</p> : (
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              {m.reviews.map((r, i) => (
                <figure key={i} className="rounded-2xl border border-line bg-surface p-5">
                  <Stars value={r.rating!} />
                  {r.review && <blockquote className="mt-2 text-sm leading-relaxed text-white/90">“{r.review}”</blockquote>}
                  <figcaption className="mt-3 text-xs font-semibold text-muted">{r.student} · {formatDate(r.ratedAt)}</figcaption>
                </figure>
              ))}
            </div>
          )}
        </section>

        {m.groups.length > 0 && (
          <section>
            <NeonTitle>Turmas deste mentor</NeonTitle>
            <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {m.groups.map((g) => (
                <OfferCard key={g.id} href={`/mentorias/grupos/${g.id}`} image={imageUrl("grupo", g.id, g.coverKey, g.coverVersion) ?? cover} title={g.title}
                  price={<SalesPrice price={g.priceCents} />}
                  actions={<AccentLink href={`/mentorias/grupos/${g.id}`} className="min-h-10 px-3 text-xs">Mais detalhes</AccentLink>} />
              ))}
            </div>
          </section>
        )}

        <p className="text-xs text-muted">Cancelamentos e reagendamentos pelo aluno até {m.cancelHours} h antes da sessão devolvem o crédito. Horários no fuso {tz.replace("_", " ")}.</p>
      </div>
    </SalesTheme>
  );
}
