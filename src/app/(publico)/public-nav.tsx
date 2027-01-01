"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "@/components/ui";

/** Menu do site. No celular vira uma segunda linha, com rolagem. */
export function PublicNav({ plans, className }: { plans: boolean; className?: string }) {
  const path = usePathname();
  const items = [
    { href: "/cursos", label: "Cursos" },
    ...(plans ? [{ href: "/assinaturas", label: "Planos" }] : []),
    { href: "/validar", label: "Validar certificado" },
  ];
  return (
    <nav aria-label="Principal" className={cx("gap-7 text-[15px] font-semibold", className)}>
      {items.map((i) => {
        const on = path === i.href || path.startsWith(i.href + "/");
        return <Link key={i.href} href={i.href} aria-current={on ? "page" : undefined} className={cx("shrink-0 border-b-[3px] py-2.5", on ? "border-brand text-ink" : "border-transparent text-muted hover:text-ink")}>{i.label}</Link>;
      })}
    </nav>
  );
}
