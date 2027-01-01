import { academyCover } from "@/lib/academy-art";
import Link from "next/link";
import { headers } from "next/headers";
import type { Metadata } from "next";
import { resolvePublicCompany } from "@/server/tenant";
import { storefront, coursePrice } from "@/server/commerce";
import { MODALITIES } from "@/server/courses";
import { salesConfig } from "@/server/branding";
import { imageUrl } from "@/server/sales-images";
import { formatCurrency } from "@/lib/format";
import { SectionTitle } from "@/components/ui";
import { AccentLink, OfferCard, SalesPrice, SalesTheme } from "@/components/sales";

export const metadata: Metadata = { title: "Cursos" };

export default async function StorePage({ searchParams }: { searchParams: Promise<{ q?: string; categoria?: string }> }) {
  const company = await resolvePublicCompany((await headers()).get("host"));
  if (!company) return <p className="p-8 text-center text-muted">Nenhuma escola configurada.</p>;
  const sp = await searchParams;
  const q = sp.q?.slice(0, 80);
  const [{ courses, combos, categories }, cfg] = await Promise.all([storefront(company.id, { q, category: sp.categoria }), salesConfig(company.id)]);
  const filtered = !!(q || sp.categoria);
  const end = (c: { offerEndsAt: Date | null }) => c.offerEndsAt ?? cfg.offerEndsAt;

  return (
    <SalesTheme cfg={cfg} className="min-h-full">
      <div className="mx-auto max-w-7xl px-5 py-12 sm:px-8 lg:py-14">
        <div className="flex flex-wrap items-end justify-between gap-x-12 gap-y-6">
          <div className="flex-[1_1_380px]">
            <h1 className="text-4xl font-extrabold sm:text-5xl">{filtered ? "Cursos encontrados" : "Encontre o treinamento certo"}</h1>
            <p className="mt-3 text-lg text-muted">{courses.length === 1 ? "1 curso" : `${courses.length} cursos`} de {company.branding?.displayName ?? company.name}.</p>
          </div>
          <form className="flex flex-[0_1_460px] items-end gap-2.5" role="search">
            <label className="min-w-0 flex-1 text-[15px] font-semibold">Buscar por curso ou NR
              <input type="search" name="q" defaultValue={q} className="mt-1.5 block min-h-12 w-full border border-muted/70 bg-surface px-4 font-medium text-ink" />
            </label>
            {sp.categoria && <input type="hidden" name="categoria" value={sp.categoria} />}
            <button className="cut min-h-12 bg-brand px-6 font-bold text-brand-fg hover:bg-brand-strong">Buscar</button>
          </form>
        </div>
        {categories.length > 0 && (
          <nav className="mt-8 flex gap-2.5 overflow-x-auto pb-1 lg:flex-wrap" aria-label="Áreas">
            <Link href="/cursos" aria-current={!sp.categoria ? "true" : undefined} className={`inline-flex min-h-11 shrink-0 items-center px-4 text-[15px] font-semibold ${!sp.categoria ? "bg-attention text-[#0B0B0C]" : "bg-surface-2 hover:bg-line"}`}>Todas</Link>
            {categories.map((c) => (
              <Link key={c.slug} href={`/cursos?categoria=${c.slug}`} aria-current={sp.categoria === c.slug ? "true" : undefined} className={`inline-flex min-h-11 shrink-0 items-center px-4 text-[15px] font-semibold ${sp.categoria === c.slug ? "bg-attention text-[#0B0B0C]" : "bg-surface-2 hover:bg-line"}`}>{c.name}</Link>
            ))}
          </nav>
        )}

        {courses.length === 0 ? <p className="mt-10 text-center text-muted">{filtered ? "Nenhum curso encontrado com esses filtros." : "Os cursos serão publicados aqui em breve."}</p> : (
          <div className="mt-8 grid grid-cols-2 gap-4 sm:gap-6 md:grid-cols-3 lg:grid-cols-4">
            {courses.map((c) => (
              <OfferCard key={c.id} cover href={`/cursos/${c.slug}`}
                image={(imageUrl("curso", c.id, c.coverKey, c.coverVersion) ?? academyCover(c.title))}
                kicker={c.category?.name ?? MODALITIES[c.modality]}
                title={c.title}
                text={c.subtitle ?? `${MODALITIES[c.modality]} · ${c._count.lessons} aula${c._count.lessons === 1 ? "" : "s"}${c.workloadMinutes ? ` · ${Math.round(c.workloadMinutes / 60)} h` : ""}`}
                price={<SalesPrice price={c.priceCents} promo={c.promoPriceCents} />}
                offerEnd={end(c)} offerLabel={cfg.offerLabel}
                actions={<AccentLink href={`/cursos/${c.slug}`}>Ver curso</AccentLink>}
              />
            ))}
          </div>
        )}

        {combos.length > 0 && (
          <section className="mt-12">
            <SectionTitle title="Combos" />
            <div className="grid grid-cols-2 gap-4 sm:gap-6 md:grid-cols-3 lg:grid-cols-4">
              {combos.map((k) => {
                const list = k.courses.reduce((s, c) => s + (coursePrice(c.course) ?? 0), 0);
                const pic = k.courses.find((c) => c.course.coverKey)?.course;
                return (
                  <OfferCard key={k.id} cover href={`/combos/${k.slug}`}
                    image={pic ? imageUrl("curso", pic.id, pic.coverKey, pic.coverVersion) : null}
                    kicker={`Combo com ${k.courses.length} cursos`}
                    title={k.title} text={k.courses.map((c) => c.course.title).join(" · ")}
                    price={<p className="font-extrabold">{list > k.priceCents && <s className="mr-2 text-sm font-medium text-muted">{formatCurrency(list)}</s>}{formatCurrency(k.priceCents)}</p>}
                    offerEnd={cfg.offerEndsAt} offerLabel={cfg.offerLabel}
                    actions={<AccentLink href={`/combos/${k.slug}`}>Ver combo</AccentLink>}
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
