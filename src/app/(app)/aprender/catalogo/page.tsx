/* eslint-disable @next/next/no-img-element */
import { TrainingArt } from "@/components/training-art";
import { academyCover, academyBanner } from "@/lib/academy-art";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/rbac/context";
import { catalog } from "@/server/learning";
import { LEVELS, MODALITIES } from "@/server/courses";
import { formatCurrency } from "@/lib/format";
import { coursePrice, PRICE_UNDEFINED } from "@/lib/price";
import { imageUrl } from "@/server/sales-images";
import { getCampaigns } from "@/server/catalog-campaigns";
import { CampaignCarousel } from "./campaign-carousel";
import { EnrollButton } from "./enroll";
import { Button, ButtonLink, EmptyState, SectionTitle } from "@/components/ui";

export const metadata = { title: "Catálogo de cursos" };

type Course = Awaited<ReturnType<typeof catalog>>[number];
function CourseCard({ c }: { c: Course }) {
  const price = coursePrice(c);
  const image = imageUrl("curso", c.id, c.coverKey, c.coverVersion) ?? academyCover(c.title);
  return (
    <article className="flex w-[min(60vw,250px)] shrink-0 snap-start flex-col bg-surface">
      {image ? <img src={image} alt="" className="aspect-[3/4] w-full bg-surface-2 object-cover" loading="lazy" /> : <TrainingArt title={c.title} className="aspect-[3/4] w-full" />}
      <div className="flex flex-1 flex-col gap-1 p-4 pb-5">
        <p className="text-sm font-semibold text-brand">{MODALITIES[c.modality]}, {LEVELS[c.level].toLowerCase()}</p>
        <h3 className="text-[17px] font-bold leading-snug">{c.title}</h3>
        {c.subtitle && <p className="line-clamp-2 text-sm text-muted">{c.subtitle}</p>}
        <p className="text-sm text-muted">{c._count.lessons} aula(s){c.workloadMinutes ? `, ${Math.round(c.workloadMinutes / 60)} h` : ""}</p>
        <div className="mt-auto space-y-3 pt-4">
          <p className="text-lg font-bold">{price === null ? PRICE_UNDEFINED : price ? <>{c.promoPriceCents != null && c.priceCents != null && <s className="mr-2 text-sm font-normal text-muted">{formatCurrency(c.priceCents)}</s>}{formatCurrency(price)}</> : "Gratuito"}</p>
          {c.enrolled ? <ButtonLink href={`/aprender/${c.id}`} className="w-full">Ir para o curso</ButtonLink>
            : !c.open ? <span className="text-sm text-muted">Matrículas encerradas</span>
            : price === null ? <ButtonLink href={`/cursos/${c.slug}`} variant="secondary" className="w-full">Ver curso</ButtonLink>
            : price ? <ButtonLink href={`/cursos/${c.slug}`} className="w-full">Ver e comprar</ButtonLink>
            : <EnrollButton courseId={c.id} />}
        </div>
      </div>
    </article>
  );
}

export default async function CatalogPage({searchParams}: {searchParams: Promise<{q?:string; categoria?:string}>}) {
  const ctx = await requireAuth();
  if (!can(ctx,"learning.self")) redirect("/sem-permissao");
  const rows=await catalog(ctx);
  const sp=await searchParams;
  const q=(typeof sp.q==="string" ? sp.q : "").trim().slice(0,150);
  const category=typeof sp.categoria==="string" ? sp.categoria : "";
  const normalize=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("pt-BR");
  const categories=[...new Set(rows.map(c=>c.category?.name ?? "Outros cursos"))];
  const filtered=rows.filter(c=>(!category || (c.category?.name ?? "Outros cursos")===category) && (!q || normalize([c.title,c.subtitle,c.owner.name,c.category?.name].join(" ")).includes(normalize(q))));
  const campaigns=await getCampaigns(ctx.companyId!);
  const slides=campaigns.filter(c=>c.enabled && (!c.courseId || rows.some(r=>r.id===c.courseId))).map(c=>{const course=rows.find(r=>r.id===c.courseId);return {title:c.title,subtitle:c.subtitle,image:academyBanner,poster:course?(imageUrl("curso",course.id,course.coverKey,course.coverVersion) ?? academyCover(course.title)):null,href:course?(course.enrolled?`/aprender/${course.id}`:`/cursos/${course.slug}`):"#vitrine",label:course?"Ver curso":"Explorar cursos"};});
  if(!slides.length)slides.push({title:"Sua próxima conquista começa aqui.",subtitle:"Explore cursos, treinamentos e mentorias. Evolua no seu ritmo.",image:academyBanner,poster:null,href:"#vitrine",label:"Explorar cursos"});
  const field = "mt-1.5 block min-h-12 w-full border border-muted/70 bg-surface px-4 font-medium text-ink";
  return (
    <>
      <CampaignCarousel slides={slides} />
      <section id="vitrine" className="mt-10 scroll-mt-20">
        <form className="flex flex-wrap items-end gap-3" method="get">
          <label className="min-w-0 flex-[1_1_260px] text-[15px] font-semibold">Buscar curso, NR ou professor<input type="search" name="q" defaultValue={q} className={field} /></label>
          <label className="flex-[0_1_280px] text-[15px] font-semibold">Área<select name="categoria" defaultValue={category} className={field}><option value="">Todas</option>{categories.map((c) => <option key={c}>{c}</option>)}</select></label>
          <Button className="min-h-12 px-6">Buscar</Button>
          {(q || category) && <Link href="/aprender/catalogo" className="px-2 py-3 font-semibold text-brand hover:underline">Limpar</Link>}
        </form>
        <p className="mt-4 text-sm text-muted">{filtered.length} curso(s)</p>
        {filtered.length === 0 && <div className="mt-6"><EmptyState title="Nenhum curso encontrado">Tente outra palavra ou escolha todas as áreas.</EmptyState></div>}
        {categories.map((name) => {
          const list = filtered.filter((c) => (c.category?.name ?? "Outros cursos") === name);
          return list.length > 0 && (
            <section key={name} className="mt-12">
              <SectionTitle title={name} className="mb-5" />
              <div tabIndex={0} aria-label={`Cursos de ${name}`} className="flex snap-x gap-4 overflow-x-auto pb-4 sm:gap-6">{list.map((c) => <CourseCard key={c.id} c={c} />)}</div>
            </section>
          );
        })}
      </section>
    </>
  );
}
