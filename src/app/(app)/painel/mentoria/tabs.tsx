import Link from "next/link";
import { cx } from "@/components/ui";

const TABS = [
  ["/painel/mentoria", "Agenda"],
  ["/painel/mentoria/perfil", "Perfil e horários"],
  ["/painel/mentoria/pacotes", "Pacotes"],
  ["/painel/mentoria/grupos", "Grupos"],
  ["/painel/mentoria/mentorados", "Mentorados"],
] as const;

export function MentorTabs({ active }: { active: string }) {
  return (
    <nav aria-label="Mentoria" className="mb-4 flex gap-1 overflow-x-auto border-b border-line">
      {TABS.map(([href, label]) => (
        <Link key={href} href={href} aria-current={href === active ? "page" : undefined}
          className={cx("whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium", href === active ? "border-brand text-brand" : "border-transparent text-muted hover:text-ink")}>{label}</Link>
      ))}
    </nav>
  );
}
