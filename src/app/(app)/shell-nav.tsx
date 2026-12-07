"use client";

import Link from "next/link";
import { useState } from "react";
import { usePathname } from "next/navigation";
import { cx } from "@/components/ui";

type Item = { href: string; label: string; icon: string; mobile?: boolean; short?: string; section?: string };

function active(path: string, href: string, all?: Item[]) {
  if (href === "/painel") return path === "/painel";
  if (!(path === href || path.startsWith(href + "/"))) return false;
  // o item mais específico ganha (ex.: /aprender/catalogo vs /aprender)
  return !all?.some((o) => o.href !== href && o.href.startsWith(href + "/") && (path === o.href || path.startsWith(o.href + "/")));
}

export function SideNav({ items }: { items: Item[] }) {
  const path = usePathname();
  const [query,setQuery] = useState("");
  const filtered = items.filter(i => `${i.label} ${i.section ?? ""}`.toLocaleLowerCase("pt-BR").includes(query.trim().toLocaleLowerCase("pt-BR")));
  return (
    <nav className="space-y-1" aria-label="Menu principal">
      <label className="mb-3 block"><span className="sr-only">Buscar no menu</span><input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Buscar no menu…" className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2.5 text-sm text-ink" /></label>
      {filtered.length===0 && <p className="px-3 py-2 text-sm text-muted">Nenhum item encontrado.</p>}
      {filtered.map((i, n) => (
        <div key={i.href}>
          {i.section && i.section !== filtered[n - 1]?.section && <p className="px-3 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-wider text-muted">{i.section}</p>}
          <Link href={i.href} aria-current={active(path, i.href, items) ? "page" : undefined}
            className={cx("flex items-center gap-3 rounded-xl border-l-2 border-transparent px-3 py-2.5 text-sm font-medium transition-colors",
              active(path, i.href, items) ? "border-l-brand bg-brand-soft text-brand-strong dark:text-brand-accent" : "text-muted hover:bg-surface-2 hover:text-ink")}>
            <span aria-hidden className="w-5 text-center">{i.icon}</span>{i.label}
          </Link>
        </div>
      ))}
    </nav>
  );
}

export function BottomNav({ items }: { items: Item[] }) {
  const path = usePathname();
  const [expanded,setExpanded] = useState(false);
  const list = items.filter((i) => i.mobile).slice(0, 4);
  return (
    <><div key={path} className={expanded ? "fixed inset-x-0 bottom-16 z-40 max-h-[70dvh] overflow-y-auto rounded-t-3xl border border-line bg-surface p-4 shadow-2xl lg:hidden" : "hidden"}><div className="mb-3 flex items-center justify-between"><h2 className="font-bold">Todos os módulos</h2><button type="button" onClick={()=>setExpanded(false)} className="rounded-lg border border-line px-3 py-2 text-sm">Fechar</button></div><div onClick={e=>{if((e.target as HTMLElement).closest("a"))setExpanded(false)}}><SideNav items={items}/></div></div><nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 backdrop-blur lg:hidden" aria-label="Menu inferior" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
      <ul className="grid" style={{ gridTemplateColumns: `repeat(${list.length+1}, minmax(0, 1fr))` }}>
        {list.map((i) => (
          <li key={i.href}>
            <Link href={i.href} aria-current={active(path, i.href, items) ? "page" : undefined}
              className={cx("flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium", active(path, i.href, items) ? "text-brand" : "text-muted")}>
              <span aria-hidden className="text-lg leading-none">{i.icon}</span>
              <span className="max-w-full truncate px-1">{i.short ?? i.label}</span>
            </Link>
          </li>
        ))}
        <li><button type="button" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)} className="flex min-h-14 w-full flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-muted"><span aria-hidden className="text-lg">☰</span>Mais</button></li>
      </ul>
    </nav></>
  );
}
