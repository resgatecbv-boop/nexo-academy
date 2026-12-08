/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { requirePermission } from "@/lib/auth/current";
import { can } from "@/lib/rbac/context";
import { listMentors } from "@/server/mentorship/mentors";
import { listOpenGroups } from "@/server/mentorship/groups";
import { companyTz } from "@/server/mentorship/mentors";
import { tzFormat } from "@/server/mentorship/view";
import { salesConfig } from "@/server/branding";
import { imageUrl } from "@/server/sales-images";
import { formatCurrency } from "@/lib/format";
import { EmptyState } from "@/components/ui";
import { AccentLink, OfferCard, SalesHero, SalesPrice, SalesTheme, WhatsAppButton, whatsappLink } from "@/components/sales";

export const metadata = { title: "Mentorias" };

export default async function MentoriasPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const ctx = await requirePermission("learning.self");
  const q = (await searchParams).q?.trim().slice(0, 60) || undefined;
  const [mentors, groups, tz, cfg] = await Promise.all([listMentors(ctx, q), listOpenGroups(ctx), companyTz(ctx.companyId!), salesConfig(ctx.companyId)]);
  const t = tzFormat(tz);
  const featured = mentors[0];
  const cover = featured ? imageUrl("mentor-capa", featured.id, featured.coverKey, featured.imageVersion) : null;
  const from = featured?.packages[0];

  return (
    <SalesTheme cfg={cfg} bleed>
      {featured && !q ? (
        <SalesHero
          image={cover}
          eyebrow="Mentoria"
          title={featured.headline}
          subtitle={featured.bio?.split("\n")[0]}
          price={from && (from.priceCents === 0 ? <p className="text-lg font-extrabold text-brand">Primeira sessão grátis</p> : <p className="text-lg font-extrabold text-white">a partir de {formatCurrency(from.priceCents)}</p>)}
          offerEnd={cfg.offerEndsAt} offerLabel={cfg.offerLabel}
          avatar={<MentorChip name={featured.user.name} photo={imageUrl("mentor-foto", featured.id, featured.photoKey, featured.imageVersion)} />}
          actions={<>
            <AccentLink href={`/mentorias/${featured.id}`}>Mais detalhes</AccentLink>
            <WhatsAppButton href={whatsappLink(cfg, `a mentoria com ${featured.user.name}`)} />
          </>}
        />
      ) : (
        <div className="px-5 pb-4 pt-10"><h1 className="text-3xl font-extrabold text-white">Mentorias</h1></div>
      )}

      <div className="mx-auto max-w-[1440px] space-y-10 px-5 pb-10">
        <form className="flex gap-2" role="search">
          <label htmlFor="q" className="sr-only">Buscar mentor</label>
          <input id="q" name="q" defaultValue={q} placeholder="Buscar por nome, área ou especialidade" className="min-h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm text-ink placeholder:text-muted" />
          <button className="min-h-11 rounded-lg bg-brand px-4 text-sm font-bold text-brand-fg">Buscar</button>
        </form>
        <div className="flex flex-wrap gap-2 text-sm">
          <Link href="/mentorias/minhas" className="rounded-full border border-line px-3 py-1.5 font-semibold hover:bg-surface-2">Minhas mentorias</Link>
          {can(ctx, "mentorships.manage_own") && <Link href="/painel/mentoria" className="rounded-full border border-line px-3 py-1.5 font-semibold hover:bg-surface-2">Sou mentor</Link>}
        </div>

        <section>
          <h2 className="mb-4 text-2xl font-extrabold text-white">Mentorias individuais</h2><p className="mb-4 text-sm text-white/70">Escolha um especialista e avance com acompanhamento personalizado.</p>
          {mentors.length === 0 ? <EmptyState title={q ? "Nenhum mentor encontrado" : "Nenhum mentor disponível ainda"} /> : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {mentors.map((m) => {
                const p = m.packages[0];
                return (
                  <OfferCard key={m.id} href={`/mentorias/${m.id}`}
                    image={imageUrl("mentor-capa", m.id, m.coverKey, m.imageVersion)}
                    kicker={<MentorChip name={m.user.name} photo={imageUrl("mentor-foto", m.id, m.photoKey, m.imageVersion)} center />}
                    title={m.headline}
                    text={m.ratingCount > 0 ? `★ ${m.ratingAvg!.toFixed(1)} em ${m.ratingCount} ${m.ratingCount === 1 ? "avaliação" : "avaliações"} · ${m.sessionMinutes} min por sessão` : `${m.sessionMinutes} min por sessão`}
                    price={p && (p.priceCents === 0 ? <span className="font-extrabold text-brand">Sessão grátis</span> : <span className="font-extrabold">a partir de {formatCurrency(p.priceCents)}</span>)}
                    offerEnd={cfg.offerEndsAt} offerLabel={cfg.offerLabel}
                    actions={<>
                      <AccentLink href={`/mentorias/${m.id}`} className="min-h-10 px-3 text-xs">Mais detalhes</AccentLink>
                      <WhatsAppButton href={whatsappLink(cfg, `a mentoria com ${m.user.name}`)} className="min-h-10 px-3 text-xs" />
                    </>}
                  />
                );
              })}
            </div>
          )}
        </section>

        <section>
          <h2 className="mb-4 text-2xl font-extrabold text-white">Mentorias em grupo</h2><p className="mb-4 text-sm text-white/70">Encontre turmas com inscrições abertas e aprenda em comunidade.</p>
          {groups.length === 0 ? <EmptyState title="Nenhum grupo com inscrições abertas" /> : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {groups.map((g) => (
                <OfferCard key={g.id} href={`/mentorias/grupos/${g.id}`}
                  image={imageUrl("grupo", g.id, g.coverKey, g.coverVersion) ?? imageUrl("mentor-capa", g.mentorId, g.mentor.coverKey, g.mentor.imageVersion)}
                  kicker={<span className={`mb-3 rounded-full px-2.5 py-0.5 text-xs font-bold ${g.seatsLeft > 0 ? "bg-brand text-brand-fg" : "bg-amber-400 text-black"}`}>{g.seatsLeft > 0 ? `${g.seatsLeft} vaga${g.seatsLeft === 1 ? "" : "s"}` : "Lotado"}</span>}
                  title={g.title}
                  text={`com ${g.mentor.user.name} · ${g._count.sessions} encontro${g._count.sessions === 1 ? "" : "s"}${g.sessions[0] ? ` · começa ${t.dt(g.sessions[0].startsAt)}` : ""}`}
                  price={<SalesPrice price={g.priceCents} />}
                  offerEnd={cfg.offerEndsAt} offerLabel={cfg.offerLabel}
                  actions={<>
                    <AccentLink href={`/mentorias/grupos/${g.id}`} className="min-h-10 px-3 text-xs">Mais detalhes</AccentLink>
                    <WhatsAppButton href={whatsappLink(cfg, `a turma ${g.title}`)} className="min-h-10 px-3 text-xs" />
                  </>}
                />
              ))}
            </div>
          )}
        </section>
      </div>
    </SalesTheme>
  );
}

function MentorChip({ name, photo, center }: { name: string; photo: string | null; center?: boolean }) {
  return (
    <span className={`mb-2 flex items-center gap-2 ${center ? "justify-center" : ""}`}>
      {photo ? <img src={photo} alt="" className="size-10 rounded-full border-2 border-brand object-cover" />
        : <span className="grid size-10 place-items-center rounded-full border-2 border-brand bg-black/50 text-sm font-bold text-white">{name.slice(0, 1)}</span>}
      <span className="text-sm font-bold text-white">{name}</span>
    </span>
  );
}
