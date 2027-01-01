"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { cx } from "@/components/ui";

/** Gestão (/painel, /conta) segue o tema escolhido pela pessoa; a área de estudo é sempre escura. */
const isOffice = (path: string) => path === "/painel" || path.startsWith("/painel/") || path === "/conta" || path.startsWith("/conta/");

export function Area({ student, className, children }: { student: boolean; className?: string; children: ReactNode }) {
  const path = usePathname();
  return <div className={cx("bg-bg text-ink", (student || !isOffice(path)) && "dark", className)}>{children}</div>;
}
