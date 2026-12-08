"use client";

import Link from "next/link";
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

export function SideNav({ items }: { items: Item[] }) {
  const path = usePathname();
  return (
    <nav className="space-y-1" aria-label="Menu principal">
      {items.map((i, n) => (
        <div key={i.href}>
          {i.section && i.section !== items[n - 1]?.section && <p className="px-3 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-wider text-muted">{i.section}</p>}
          <Link href={i.href} aria-current={active(path, i.href, items) ? "page" : undefined}
            className={cx("flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
              active(path, i.href, items) ? "border-l-2 border-brand bg-brand-soft text-brand-strong dark:text-brand-accent" : "text-muted hover:bg-surface-2 hover:text-ink")}>
            <NavIcon href={i.href}/>{i.label}
          </Link>
        </div>
      ))}
    </nav>
  );
}

export function BottomNav({ items }: { items: Item[] }) {
  const path = usePathname();
  const list = items.filter((i) => i.mobile).slice(0, 5);
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 backdrop-blur lg:hidden" aria-label="Menu inferior" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
      <ul className="grid" style={{ gridTemplateColumns: `repeat(${list.length}, minmax(0, 1fr))` }}>
        {list.map((i) => (
          <li key={i.href}>
            <Link href={i.href} aria-current={active(path, i.href, items) ? "page" : undefined}
              className={cx("flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium", active(path, i.href, items) ? "text-brand" : "text-muted")}>
              <NavIcon href={i.href}/>
              <span className="max-w-full truncate px-1">{i.short ?? i.label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
