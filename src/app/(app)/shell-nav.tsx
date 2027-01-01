"use client";

import Link from "next/link";
import { useState } from "react";
import { usePathname } from "next/navigation";
import { cx } from "@/components/ui";

type Item = { href: string; label: string; icon: string; mobile?: boolean; short?: string; section?: string };


function NavIcon({href}: {href:string}) {
  const paths: Record<string,string> = {
    "/painel":"M3 10l9-7 9 7v10H3z M9 20v-7h6v7",
    "/aprender":"M7 4l14 8-14 8z",
    "/aprender/catalogo":"M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14 M15 15l6 6",
    "/aprender/avaliacoes":"M5 3h14v18H5z M8 8h8 M8 12h8 M8 16h5",
    "/certificados":"M4 3h16v12H4z M9 15v7l3-2 3 2v-7 M8 7h8 M8 10h5",
    "/mentorias":"M3 4h18v13H9l-6 4z M7 9h10 M7 13h6",
    "/carrinho":"M2 3h3l3 13h11l3-10H6 M9 21h.01 M18 21h.01",
    "/conta":"M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M4 21v-2a8 8 0 0 1 16 0v2",
    "/painel/usuarios":"M9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M2 21v-2a7 7 0 0 1 14 0v2 M17 4a4 4 0 0 1 0 7 M18 14a5 5 0 0 1 4 5",
    "/painel/cursos":"M3 4h8v16H3z M13 4h8v16h-8z",
    "/painel/vendas":"M3 20h18 M5 17v-5 M12 17V7 M19 17V3",
    "/painel/identidade-visual":"M12 3a9 9 0 1 0 0 18h2a2 2 0 0 0 0-4 2 2 0 0 1 0-4h3a4 4 0 0 0 4-4c0-3-4-6-9-6z M7 9h.01 M11 6h.01 M16 7h.01",
  };
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" className="size-5 shrink-0"><path d={paths[href] ?? "M4 4h16v16H4z M8 9h8 M8 13h8 M8 17h5"}/></svg>;
}

function active(path: string, href: string, all?: Item[]) {
  if (href === "/painel") return path === "/painel";
  if (!(path === href || path.startsWith(href + "/"))) return false;
  // o item mais específico ganha (ex.: /aprender/catalogo vs /aprender)
  return !all?.some((o) => o.href !== href && o.href.startsWith(href + "/") && (path === o.href || path.startsWith(o.href + "/")));
}

function areaFor(href:string) {
  if (href === "/painel/mentoria") return "mentor";
  if (href === "/painel/cursos" || href === "/painel/biblioteca" || href === "/painel/ia/criar-curso") return "professor";
  if (href === "/painel" || href === "/conta") return "common";
  return href.startsWith("/painel/") ? "gestao" : "aluno";
}
const AREAS = [{id:"aluno",label:"Aluno"},{id:"professor",label:"Professor"},{id:"mentor",label:"Mentor"},{id:"gestao",label:"Gestão"}] as const;
export function SideNav({ items }: { items: Item[] }) {
  const path = usePathname();
  const [selected,setSelected]=useState<string|null>(null);
  const areas=AREAS.filter(a=>items.some(i=>areaFor(i.href)===a.id));
  const currentItem=[...items].filter(i=>active(path,i.href,items)).sort((a,b)=>b.href.length-a.href.length)[0];
  const currentArea=currentItem ? areaFor(currentItem.href) : "common";
  const automatic=currentArea==="common" ? (areas.find(a=>a.id==="gestao")?.id ?? areas[0]?.id ?? "all") : currentArea;
  const mode=selected && (selected==="all"||areas.some(a=>a.id===selected)) ? selected : automatic;
  const visible=items.filter(i=>mode==="all" || areaFor(i.href)==="common" || areaFor(i.href)===mode || (mode==="gestao" && areaFor(i.href)==="professor"));
  return (
    <nav className="space-y-1" aria-label="Menu principal">
      {areas.length>1 && <div className="mb-3 rounded-xl border border-line bg-surface-2 p-2"><p className="mb-2 px-1 text-[13px] font-semibold text-muted">Ambiente de trabalho</p><div className="grid grid-cols-2 gap-1">{[...areas,{id:"all",label:"Todos"}].map(a=><button type="button" key={a.id} onClick={()=>setSelected(a.id)} aria-pressed={mode===a.id} className={cx("rounded-md px-2 py-2 text-xs font-semibold",mode===a.id?"bg-brand text-brand-fg":"text-muted hover:bg-surface")}>{a.label}</button>)}</div></div>}
      {visible.map((i,n)=> <div key={i.href}>
        {i.section && i.section!==visible[n-1]?.section && <p className="px-3 pb-1 pt-4 text-[13px] font-medium text-muted">{i.section}</p>}
        <Link href={i.href} aria-current={active(path,i.href,items)?"page":undefined} className={cx("flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",active(path,i.href,items)?"cut bg-brand font-bold text-brand-fg":"text-muted hover:bg-surface-2 hover:text-ink")}><NavIcon href={i.href}/>{i.label}</Link>
      </div>)}
    </nav>
  );
}

const TOP = ["/aprender", "/aprender/catalogo", "/aprender/avaliacoes", "/mentorias", "/certificados"];

/** Menu do aluno no topo (computador): o dia a dia à vista e o restante em "Mais". */
export function TopNav({ items }: { items: Item[] }) {
  const path = usePathname();
  const main = TOP.flatMap((h) => items.find((i) => i.href === h) ?? []);
  const rest = items.filter((i) => !TOP.includes(i.href));
  const label = (i: Item) => i.label.replace(/^(Minhas|Meus) (avaliações|certificados)$/, (_, __, n: string) => n[0].toUpperCase() + n.slice(1));
  const cls = (on: boolean) => cx("border-b-[3px] py-2.5", on ? "border-brand text-ink" : "border-transparent text-muted hover:text-ink");
  return (
    <nav aria-label="Menu principal" className="hidden flex-1 items-center gap-6 text-[15px] font-semibold lg:flex">
      {main.map((i) => <Link key={i.href} href={i.href} aria-current={active(path, i.href, items) ? "page" : undefined} className={cls(active(path, i.href, items))}>{label(i)}</Link>)}
      {rest.length > 0 && (
        <details key={path} className="group relative">
          <summary className={cx("cursor-pointer list-none [&::-webkit-details-marker]:hidden", cls(rest.some((i) => active(path, i.href, items))))}>Mais <span aria-hidden className="inline-block transition-transform group-open:rotate-180">▾</span></summary>
          <ul className="absolute right-0 top-full z-30 mt-2 w-64 border border-line bg-surface py-2">
            {rest.map((i) => <li key={i.href}><Link href={i.href} className="flex min-h-11 items-center gap-3 px-4 text-sm font-medium hover:bg-surface-2"><NavIcon href={i.href} />{i.label}</Link></li>)}
          </ul>
        </details>
      )}
    </nav>
  );
}

export function BottomNav({ items, student }: { items: Item[]; student: boolean }) {
  const path = usePathname();
  const list = items.filter((i) => i.mobile).slice(0, 5);
  const [expanded,setExpanded]=useState(false);
  return (
    <nav className="dark fixed inset-x-0 bottom-0 z-30 border-t border-surface-2 bg-bg text-ink lg:hidden" aria-label="Menu inferior" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
      {expanded && <div className="max-h-[60vh] overflow-y-auto border-b border-line p-3"><SideNav items={items}/></div>}
      <ul className="grid" style={{ gridTemplateColumns: `repeat(${list.length+1}, minmax(0, 1fr))` }}>
        {list.map((i) => (
          <li key={i.href}>
            <Link href={i.href} aria-current={active(path, i.href, items) ? "page" : undefined}
              className={cx("flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium", active(path, i.href, items) ? "text-brand" : "text-muted")}>
              <NavIcon href={i.href}/>
              <span className="max-w-full truncate px-1">{i.short ?? i.label}</span>
            </Link>
          </li>
        ))}
        <li><button type="button" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)} className="flex min-h-14 w-full flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-muted"><span aria-hidden className="text-lg">☰</span>Menu</button></li>
      </ul>
    </nav>
  );
}
