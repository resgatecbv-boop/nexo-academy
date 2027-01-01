/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { headers } from "next/headers";
import { resolvePublicCompany } from "@/server/tenant";
import { ButtonLink, SectionTitle } from "@/components/ui";
import { getAuth } from "@/lib/auth/current";
import { storefront } from "@/server/commerce";
import { salesConfig } from "@/server/branding";
import { imageUrl } from "@/server/sales-images";
import { MODALITIES } from "@/server/courses";
import { academyBanner, academyCover } from "@/lib/academy-art";
import { OfferCard, SalesPrice, whatsappLink } from "@/components/sales";
import { validateCodeAction } from "@/app/actions/assessments";

const BUSINESS = [
  ["Matrícula da equipe inteira", "Importe os colaboradores por planilha e matricule em lote."],
  ["Vencimentos sob controle", "Saiba quem precisa de reciclagem antes do prazo acabar."],
  ["Relatórios prontos para auditoria", "Progresso, notas e certificados por setor e por pessoa."],
];

export default async function Home() {
  const [company, ctx] = await Promise.all([resolvePublicCompany((await headers()).get("host")), getAuth()]);
  const [store, cfg] = await Promise.all([company ? storefront(company.id) : null, salesConfig(company?.id)]);
  const courses = store?.courses ?? [];
  const nrs = courses.filter((c) => /^NR\b/i.test(c.title));
  const shelf = (nrs.length >= 4 ? nrs : courses).slice(0, 5);
  const wa = whatsappLink(cfg, "treinamentos para a minha empresa");
  return (
    <>
      <section className="relative isolate overflow-hidden">
        <img src={academyBanner} alt="" className="absolute inset-0 -z-20 size-full object-cover object-[80%_30%]" />
        <div className="absolute inset-0 -z-10 bg-[linear-gradient(0deg,var(--bg)_30%,rgb(11_11_12/.35))] md:bg-[linear-gradient(90deg,var(--bg)_30%,transparent_75%)]" />
        <div className="mx-auto flex min-h-[560px] max-w-7xl flex-col items-start justify-end gap-6 px-5 py-14 sm:px-8 md:justify-center lg:min-h-[600px]">
          <h1 className="max-w-2xl text-4xl font-extrabold leading-[1.02] sm:text-5xl lg:text-[64px]">Treinamento para quem não pode errar</h1>
          <p className="max-w-[46ch] text-lg text-white/85 sm:text-xl">Cursos, trilhas e mentorias com certificado que qualquer empresa pode conferir.</p>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="/cursos" className="min-h-13 px-7 text-[17px]">{courses.length > 1 ? `Ver os ${courses.length} cursos` : "Ver os cursos"}</ButtonLink>
            {ctx ? <ButtonLink href="/painel" variant="secondary" className="min-h-13 px-7 text-[17px]">Ir para o meu painel</ButtonLink>
              : <ButtonLink href="/cadastro" variant="secondary" className="min-h-13 px-7 text-[17px]">Criar minha conta</ButtonLink>}
          </div>
        </div>
      </section>

      {shelf.length > 0 && (
        <section className="mx-auto max-w-7xl px-5 py-16 sm:px-8 lg:py-20">
          <SectionTitle title={nrs.length >= 4 ? "Normas regulamentadoras" : "Cursos em destaque"}
            text={nrs.length >= 4 ? "Formação e reciclagem nas NRs do dia a dia da sua operação." : undefined}
            action={<ButtonLink href="/cursos" variant="secondary">Ver todos</ButtonLink>} />
          <div className="grid grid-cols-2 gap-4 sm:gap-6 md:grid-cols-3 lg:grid-cols-5">
            {shelf.map((c) => (
              <OfferCard key={c.id} cover href={`/cursos/${c.slug}`} title={c.title}
                image={imageUrl("curso", c.id, c.coverKey, c.coverVersion) ?? academyCover(c.title)}
                text={`${MODALITIES[c.modality]}${c.workloadMinutes ? `, ${Math.round(c.workloadMinutes / 60)} h` : ""}`}
                price={<SalesPrice price={c.priceCents} promo={c.promoPriceCents} className="text-base" />} />
            ))}
          </div>
        </section>
      )}

      {!!store?.categories.length && (
        <section className="bg-surface">
          <div className="mx-auto max-w-7xl px-5 py-16 sm:px-8 lg:py-20">
            <SectionTitle title="Escolha pela área de trabalho" />
            <div className="grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
              {store.categories.map((c) => (
                <Link key={c.slug} href={`/cursos?categoria=${c.slug}`} className="flex min-h-16 items-center justify-between gap-3 border-b border-line px-1 text-[17px] font-semibold hover:text-brand">
                  {c.name}<span aria-hidden className="text-brand">→</span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      <section className="paper bg-bg text-ink">
        <div className="mx-auto grid max-w-7xl gap-10 px-5 py-16 sm:px-8 lg:grid-cols-2 lg:items-center lg:gap-16 lg:py-20">
          <div>
            <SectionTitle title="Sua empresa em dia com os treinamentos" text="Um ambiente só da sua empresa para matricular, acompanhar e comprovar." />
            <a href={wa ?? "/cadastro"} {...(wa ? { target: "_blank", rel: "noopener noreferrer" } : {})} className="cut ml-10 inline-flex min-h-13 items-center bg-[#0B0B0C] px-7 text-[17px] font-bold text-white hover:bg-[#232529]">{wa ? "Falar com a equipe" : "Cadastrar minha empresa"}</a>
          </div>
          <ul>
            {BUSINESS.map(([t, d]) => <li key={t} className="border-t border-line py-5"><p className="text-lg font-bold">{t}</p><p className="text-muted">{d}</p></li>)}
          </ul>
        </div>
      </section>

      <section className="brand-band">
        <div className="mx-auto flex max-w-7xl flex-wrap items-end justify-between gap-x-12 gap-y-6 px-5 py-12 sm:px-8">
          <h2 className="max-w-xl flex-[1_1_300px] text-2xl font-extrabold leading-tight sm:text-3xl">Recebeu um certificado? Confira se ele é verdadeiro.</h2>
          <form action={validateCodeAction} className="flex flex-[0_1_460px] flex-wrap items-end gap-3">
            <label className="flex-[1_1_220px] text-[15px] font-bold">Código do certificado
              <input name="code" required placeholder="XXXX-XXXX-XXXX" className="mt-1.5 block min-h-13 w-full bg-white px-4 font-mono uppercase text-[#0B0B0C] placeholder:text-[#565A63] focus-visible:outline-[#0B0B0C]" />
            </label>
            <button className="cut min-h-13 bg-[#0B0B0C] px-7 text-[17px] font-bold text-white hover:bg-[#232529]">Conferir</button>
          </form>
        </div>
      </section>
    </>
  );
}
