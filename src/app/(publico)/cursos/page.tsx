import Link from "next/link";
import { headers } from "next/headers";
import type { Metadata } from "next";
import { resolvePublicCompany } from "@/server/tenant";
import { storefront, coursePrice } from "@/server/commerce";
import { MODALITIES } from "@/server/courses";
import { formatCurrency } from "@/lib/format";
import { CourseCard, CourseCover } from "@/components/course-card";

export const metadata: Metadata = { title: "Cursos" };

export default async function StorePage({ searchParams }: { searchParams: Promise<{ q?: string; categoria?: string }> }) {
  const company = await resolvePublicCompany((await headers()).get("host"));
  if (!company) return <p className="p-8 text-center text-muted">Nenhuma escola configurada.</p>;
  const sp = await searchParams;
  const q = sp.q?.slice(0, 80);
  const { courses, combos, categories } = await storefront(company.id, { q, category: sp.categoria });
  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="text-3xl font-extrabold tracking-tight">Cursos</h1>
      <p className="mt-1 text-muted">Formações de {company.branding?.displayName ?? company.name}.</p>
      <form className="mt-6 flex gap-2" role="search">
        <input name="q" defaultValue={q} placeholder="Buscar curso" aria-label="Buscar curso" className="min-h-11 w-full max-w-md rounded-lg border border-line bg-surface px-3" />
        {sp.categoria && <input type="hidden" name="categoria" value={sp.categoria} />}
        <button className="min-h-11 rounded-lg bg-brand px-4 font-semibold text-brand-fg hover:bg-brand-strong">Buscar</button>
      </form>
      {categories.length > 0 && (
        <nav className="mt-4 flex flex-wrap gap-2" aria-label="Categorias">
          <Link href="/cursos" className={`rounded-full border px-3 py-1 text-sm ${!sp.categoria ? "border-brand bg-brand-soft text-brand-strong" : "border-line hover:bg-surface-2"}`}>Todas</Link>
          {categories.map((c) => (
            <Link key={c.slug} href={`/cursos?categoria=${c.slug}`} className={`rounded-full border px-3 py-1 text-sm ${sp.categoria === c.slug ? "border-brand bg-brand-soft text-brand-strong" : "border-line hover:bg-surface-2"}`}>{c.name}</Link>
          ))}
        </nav>
      )}

      {combos.length > 0 && (
        <section className="mt-10">
          <h2 className="text-xl font-bold">Combos</h2>
          <div className="mt-4 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {combos.map((k) => {
              const list = k.courses.reduce((s, c) => s + coursePrice(c.course), 0);
              return (
                <Link key={k.id} href={`/combos/${k.slug}`} className="group flex flex-col rounded-2xl border border-line bg-surface p-3 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
                  <CourseCover title={k.title} label={`Combo · ${k.courses.length} cursos`} />
                  <div className="px-1 pt-3">
                    <h3 className="font-semibold group-hover:text-brand">{k.title}</h3>
                    <p className="mt-1 text-xs text-muted">{k.courses.map((c) => c.course.title).join(" · ")}</p>
                    <p className="mt-3">{list > k.priceCents && <s className="mr-1.5 text-sm text-muted">{formatCurrency(list)}</s>}<span className="font-bold">{formatCurrency(k.priceCents)}</span></p>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      <section className="mt-10">
        {combos.length > 0 && <h2 className="text-xl font-bold">Todos os cursos</h2>}
        {courses.length === 0 ? <p className="mt-8 text-center text-muted">{q || sp.categoria ? "Nenhum curso encontrado com esses filtros." : "Os cursos serão publicados aqui em breve."}</p> : (
          <div className="mt-4 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {courses.map((c) => (
              <CourseCard key={c.id} href={`/cursos/${c.slug}`} title={c.title} subtitle={c.subtitle} category={c.category?.name}
                meta={`${MODALITIES[c.modality]} · ${c._count.lessons} aula(s)${c.workloadMinutes ? ` · ${Math.round(c.workloadMinutes / 60)} h` : ""}`}
                price={c.priceCents} promo={c.promoPriceCents} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
