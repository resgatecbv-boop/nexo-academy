import { TrainingArt } from "@/components/training-art";
import { academyCover, academyBanner, academyLogo } from "@/lib/academy-art";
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

export const metadata = { title: "Catálogo de cursos" };

type Course = Awaited<ReturnType<typeof catalog>>[number];
function Cover({c}: {c: Course}) {
  const image = imageUrl("curso", c.id, c.coverKey, c.coverVersion) ?? academyCover(c.title);
  return <div className="relative aspect-[3/4] overflow-hidden bg-gradient-to-br from-orange-900 via-zinc-900 to-black">
    {image ? <img src={image} alt="" className="absolute inset-0 size-full object-cover transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none" loading="lazy"/> : <div className="absolute inset-0 flex flex-col justify-end p-5 pb-8"><TrainingArt title={c.title} className="absolute inset-0 size-full"/><div className="absolute inset-0 bg-gradient-to-t from-black via-transparent to-transparent"/><span className="relative text-xs font-bold tracking-[.2em] text-orange-400">NEXO ACADEMY</span><span className="relative mt-2 text-2xl font-black leading-tight text-white">{c.title}</span></div>}
    <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/70 to-transparent"/>
    <span className="absolute left-3 top-3 rounded-md bg-black/80 px-2 py-1 text-xs font-semibold text-white">{MODALITIES[c.modality]}</span>
  </div>;
}
function CourseCard({c}: {c: Course}) {
  const price=coursePrice(c);
  return <article className="group flex w-[min(70vw,245px)] shrink-0 snap-start flex-col overflow-hidden rounded-xl border border-white/10 bg-[#191b20] text-white transition-colors hover:border-orange-500/60">
    <Cover c={c}/>
    <div className="flex flex-1 flex-col p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-orange-300">{LEVELS[c.level]}</p>
      <h3 className="mt-2 font-bold leading-snug">{c.title}</h3>
      {c.subtitle && <p className="mt-2 line-clamp-2 text-sm text-zinc-300">{c.subtitle}</p>}
      <p className="mt-3 text-xs text-zinc-400">{c._count.lessons} aula(s){c.workloadMinutes ? ` · ${Math.round(c.workloadMinutes / 60)} h` : ""} · {c.owner.name}</p>
      <div className="mt-auto pt-5">
        <p className="mb-3 text-lg font-bold">{price === null ? PRICE_UNDEFINED : price ? <>{c.promoPriceCents != null && c.priceCents != null && <s className="mr-2 text-xs font-normal text-zinc-400">{formatCurrency(c.priceCents)}</s>}{formatCurrency(price)}</> : "Gratuito"}</p>
        {c.enrolled ? <Link href={`/aprender/${c.id}`} className="block rounded-lg bg-orange-600 px-3 py-2.5 text-center text-sm font-bold text-white hover:bg-orange-700">Ir para o curso →</Link>
          : !c.open ? <span className="text-sm text-zinc-400">Matrículas encerradas</span>
          : price === null ? <Link href={`/cursos/${c.slug}`} className="block rounded-lg border border-white/20 px-3 py-2.5 text-center text-sm font-bold text-white hover:bg-white/10">Ver curso →</Link>
          : price ? <Link href={`/cursos/${c.slug}`} className="block rounded-lg bg-orange-600 px-3 py-2.5 text-center text-sm font-bold text-white hover:bg-orange-700">Ver curso e comprar →</Link>
          : <EnrollButton courseId={c.id}/>}
      </div>
    </div>
  </article>;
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
  const featured=rows[0];
  const featuredImage=academyBanner;
  const campaigns=await getCampaigns(ctx.companyId!);
  const slides=campaigns.filter(c=>c.enabled && (!c.courseId || rows.some(r=>r.id===c.courseId))).map(c=>{const course=rows.find(r=>r.id===c.courseId);return {title:c.title,subtitle:c.subtitle,image:course?(imageUrl("curso",course.id,course.coverKey,course.coverVersion) ?? academyCover(course.title)):academyBanner,href:course?(course.enrolled?`/aprender/${course.id}`:`/cursos/${course.slug}`):"#vitrine",label:course?"Ver curso":"Explorar cursos"};});
  if(!slides.length)slides.push({title:"Sua próxima conquista começa aqui.",subtitle:"Explore cursos, treinamentos e mentorias. Evolua no seu ritmo.",image:featuredImage,href:"#vitrine",label:"Explorar cursos"});
  return <div className="min-h-screen bg-[#101114] p-3 text-white sm:p-6">
    <nav aria-label="Área de membros" className="mb-5 flex flex-wrap items-center gap-5 border-b border-white/10 pb-4 text-sm font-semibold"><img src={academyLogo} alt="Nexo Academy" className="w-36 object-contain"/><Link href="/aprender/catalogo" className="text-white">Explorar</Link><Link href="/aprender" className="text-zinc-400 hover:text-white">Minha biblioteca</Link><Link href="/mentorias" className="text-zinc-400 hover:text-white">Mentorias</Link><Link href="/certificados" className="text-zinc-400 hover:text-white">Certificados</Link></nav>
    <CampaignCarousel slides={slides}/>
    <section id="vitrine" className="mt-8 scroll-mt-20">
      <form className="flex flex-wrap items-end gap-3" method="get">
        <label className="min-w-0 flex-1 text-sm font-medium">Pesquisar<input name="q" defaultValue={q} placeholder="Curso, professor ou categoria" className="mt-1 block w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-3 text-white"/></label>
        <label className="text-sm font-medium">Categoria<select name="categoria" defaultValue={category} className="mt-1 block max-w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-3 text-white"><option value="">Todas</option>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
        <button className="rounded-lg bg-orange-600 px-5 py-3 text-sm font-bold hover:bg-orange-700">Buscar</button>
        {(q||category) && <Link href="/aprender/catalogo" className="px-2 py-3 text-sm text-orange-300">Limpar</Link>}
      </form>
      <p className="mt-4 text-xs text-zinc-400">{filtered.length} curso(s) disponível(is)</p>
      {filtered.length===0 && <p className="mt-6 rounded-xl border border-dashed border-zinc-700 p-8 text-center text-zinc-300">Nenhum curso encontrado.</p>}
      {categories.map(name=>{const list=filtered.filter(c=>(c.category?.name ?? "Outros cursos")===name);return list.length>0 && <section key={name} className="mt-8"><h2 className="mb-4 text-2xl font-black tracking-tight">{name}</h2><div tabIndex={0} aria-label={`Cursos de ${name}`} className="flex snap-x snap-mandatory gap-5 overflow-x-auto pb-5">{list.map(c=><CourseCard key={c.id} c={c}/>)}</div></section>})}
    </section>
  </div>;
}
