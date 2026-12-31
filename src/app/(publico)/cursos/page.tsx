import { academyCover, academyBanner, academyLogo } from "@/lib/academy-art";
import Link from "next/link";
import { headers } from "next/headers";
import type { Metadata } from "next";
import { resolvePublicCompany } from "@/server/tenant";
import { storefront, coursePrice } from "@/server/commerce";
import { MODALITIES } from "@/server/courses";
import { salesConfig } from "@/server/branding";
import { imageUrl } from "@/server/sales-images";
import { formatCurrency } from "@/lib/format";
import { HeroCarousel } from "@/components/hero-carousel";
import { AccentLink, OfferCard, SalesHero, SalesPrice, SalesTheme, WhatsAppButton, whatsappLink } from "@/components/sales";

export const metadata: Metadata = { title: "Cursos" };

export default async function StorePage({ searchParams }: { searchParams: Promise<{ q?: string; categoria?: string }> }) {
  const company = await resolvePublicCompany((await headers()).get("host"));
  if (!company) return <p className="p-8 text-center text-muted">Nenhuma escola configurada.</p>;
  const sp = await searchParams;
  const q = sp.q?.slice(0, 80);
  const [{ courses, combos, categories }, cfg] = await Promise.all([storefront(company.id, { q, category: sp.categoria }), salesConfig(company.id)]);
  const filtered = !!(q || sp.categoria);
  const featured = filtered ? [] : courses.filter((c) => c.coverKey).slice(0, 3);
  const end = (c: { offerEndsAt: Date | null }) => c.offerEndsAt ?? cfg.offerEndsAt;

  return (
    <SalesTheme cfg={cfg} className="min-h-full">
      {featured.length === 0 && !filtered && <section className="bg-cover bg-center px-6 py-16 text-white sm:px-12" style={{backgroundImage:`linear-gradient(90deg,rgba(0,0,0,.85),rgba(0,0,0,.25)),url(${academyBanner})`}}><p className="text-xs font-bold uppercase tracking-widest text-orange-300">Formação profissional</p><h2 className="mt-3 max-w-2xl text-4xl font-black sm:text-5xl">Invista no seu próximo nível.</h2><p className="mt-4 text-zinc-300">Explore nosso catálogo de cursos e treinamentos.</p></section>}
      {featured.length > 0 && (
        <HeroCarousel>
          {featured.map((c) => (
            <SalesHero key={c.id}
              image={(imageUrl("curso", c.id, c.coverKey, c.coverVersion) ?? academyCover(c.title))}
              eyebrow={c.category?.name ?? MODALITIES[c.modality]}
              title={c.title}
              price={<SalesPrice price={c.priceCents} promo={c.promoPriceCents} className="text-xl text-white" />}
              subtitle={c.subtitle}
              offerEnd={end(c)} offerLabel={cfg.offerLabel}
              actions={<><AccentLink href={`/cursos/${c.slug}`}>Mais detalhes</AccentLink><WhatsAppButton href={whatsappLink(cfg, `o curso ${c.title}`)} /></>}
            />
          ))}
        </HeroCarousel>
      )}

      <div className="mx-auto max-w-[1440px] px-5 py-10">
        <h1 className="text-3xl font-extrabold tracking-tight text-brand sm:text-4xl">{filtered ? "Cursos encontrados" : "Conheça nossos cursos"}</h1>
        <p className="mt-1 text-sm text-white/75">Formações de {company.branding?.displayName ?? company.name}.</p>
        <form className="mt-6 flex gap-2" role="search">
          <input name="q" defaultValue={q} placeholder="Buscar curso" aria-label="Buscar curso" className="min-h-11 w-full max-w-md rounded-lg border border-line bg-surface px-3 text-sm text-ink placeholder:text-muted" />
          {sp.categoria && <input type="hidden" name="categoria" value={sp.categoria} />}
          <button className="min-h-11 rounded-lg bg-brand px-4 text-sm font-bold text-brand-fg">Buscar</button>
        </form>
        {categories.length > 0 && (
          <nav className="mt-4 flex gap-2 overflow-x-auto pb-1" aria-label="Categorias">
            <Link href="/cursos" className={`shrink-0 rounded-full border px-3 py-1 text-sm font-semibold ${!sp.categoria ? "border-brand bg-brand text-brand-fg" : "border-line hover:bg-surface-2"}`}>Todas</Link>
            {categories.map((c) => (
              <Link key={c.slug} href={`/cursos?categoria=${c.slug}`} className={`shrink-0 rounded-full border px-3 py-1 text-sm font-semibold ${sp.categoria === c.slug ? "border-brand bg-brand text-brand-fg" : "border-line hover:bg-surface-2"}`}>{c.name}</Link>
            ))}
          </nav>
        )}

        {courses.length === 0 ? <p className="mt-10 text-center text-muted">{filtered ? "Nenhum curso encontrado com esses filtros." : "Os cursos serão publicados aqui em breve."}</p> : (
          <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {courses.map((c) => (
              <OfferCard key={c.id} href={`/cursos/${c.slug}`}
                image={(imageUrl("curso", c.id, c.coverKey, c.coverVersion) ?? academyCover(c.title))}
                kicker={<span className="mb-3 rounded bg-brand px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-brand-fg">{c.category?.name ?? MODALITIES[c.modality]}</span>}
                title={c.title}
                text={c.subtitle ?? `${MODALITIES[c.modality]} · ${c._count.lessons} aula${c._count.lessons === 1 ? "" : "s"}${c.workloadMinutes ? ` · ${Math.round(c.workloadMinutes / 60)} h` : ""}`}
                price={<SalesPrice price={c.priceCents} promo={c.promoPriceCents} />}
                offerEnd={end(c)} offerLabel={cfg.offerLabel}
                actions={<><AccentLink href={`/cursos/${c.slug}`} className="min-h-10 px-3 text-xs">Mais detalhes</AccentLink><WhatsAppButton href={whatsappLink(cfg, `o curso ${c.title}`)} className="min-h-10 px-3 text-xs" /></>}
              />
            ))}
          </div>
        )}

        {combos.length > 0 && (
          <section className="mt-12">
            <h2 className="text-2xl font-extrabold text-brand">Combos</h2>
            <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {combos.map((k) => {
                const list = k.courses.reduce((s, c) => s + (coursePrice(c.course) ?? 0), 0);
                const pic = k.courses.find((c) => c.course.coverKey)?.course;
                return (
                  <OfferCard key={k.id} href={`/combos/${k.slug}`}
                    image={pic ? imageUrl("curso", pic.id, pic.coverKey, pic.coverVersion) : null}
                    kicker={<span className="mb-3 rounded bg-brand px-2 py-0.5 text-[11px] font-extrabold uppercase text-brand-fg">Combo · {k.courses.length} cursos</span>}
                    title={k.title} text={k.courses.map((c) => c.course.title).join(" · ")}
                    price={<p className="font-extrabold">{list > k.priceCents && <s className="mr-2 text-sm font-medium text-white/60">{formatCurrency(list)}</s>}{formatCurrency(k.priceCents)}</p>}
                    offerEnd={cfg.offerEndsAt} offerLabel={cfg.offerLabel}
                    actions={<AccentLink href={`/combos/${k.slug}`} className="min-h-10 px-3 text-xs">Mais detalhes</AccentLink>}
                  />
                );
              })}
            </div>
          </section>
        )}
      </div>
    </SalesTheme>
  );
}
