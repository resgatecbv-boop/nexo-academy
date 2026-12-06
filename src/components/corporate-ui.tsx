import Link from "next/link";
import { Badge, cx } from "@/components/ui";
import { COMPLIANCE, type ComplianceCode } from "@/server/corporate/compliance";

const TONE: Record<ComplianceCode, "green" | "amber" | "red" | "gray" | "brand"> = {
  EM_DIA: "green", PROXIMO: "amber", VENCIDO: "red", NAO_REALIZADO: "red", EM_ANDAMENTO: "brand", AGUARDANDO_PRATICA: "amber",
};

export function ComplianceBadge({ status }: { status: ComplianceCode }) {
  return <Badge tone={TONE[status]}>{COMPLIANCE[status]}</Badge>;
}

export function OrgTabs({ orgId, active, orgWide }: { orgId: string; active: string; orgWide: boolean }) {
  const base = `/painel/corporativo/${orgId}`;
  const tabs: [string, string][] = [
    [base, "Conformidade"],
    [`${base}/colaboradores`, "Colaboradores"],
    [`${base}/estrutura`, orgWide ? "Funções e matriz" : "Matriz"],
    [`${base}/licencas`, "Licenças"],
    [`${base}/relatorios`, "Relatórios"],
    [`${base}/responsaveis`, "Responsáveis"],
  ];
  return (
    <nav aria-label="Portal da empresa" className="mb-4 flex gap-1 overflow-x-auto border-b border-line">
      {tabs.map(([href, label]) => (
        <Link key={href} href={href} aria-current={href === active ? "page" : undefined}
          className={cx("whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium", href === active ? "border-brand text-brand" : "border-transparent text-muted hover:text-ink")}>{label}</Link>
      ))}
    </nav>
  );
}
