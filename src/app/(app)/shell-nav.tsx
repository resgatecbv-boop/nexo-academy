"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "@/components/ui";

type Item = { href: string; label: string; icon: string; mobile?: boolean; short?: string };

function active(path: string, href: string) {
  return href === "/painel" ? path === "/painel" : path === href || path.startsWith(href + "/");
}

export function SideNav({ items }: { items: Item[] }) {
  const path = usePathname();
  return (
    <nav className="space-y-1" aria-label="Menu principal">
      {items.map((i) => (
        <Link key={i.href} href={i.href} aria-current={active(path, i.href) ? "page" : undefined}
          className={cx("flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
            active(path, i.href) ? "bg-brand-soft text-brand-strong dark:text-brand-accent" : "text-muted hover:bg-surface-2 hover:text-ink")}>
          <span aria-hidden className="w-5 text-center">{i.icon}</span>{i.label}
        </Link>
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
            <Link href={i.href} aria-current={active(path, i.href) ? "page" : undefined}
              className={cx("flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium", active(path, i.href) ? "text-brand" : "text-muted")}>
              <span aria-hidden className="text-lg leading-none">{i.icon}</span>
              <span className="max-w-full truncate px-1">{i.short ?? i.label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
