import { formatCurrency } from "@/lib/format";
import { Badge } from "@/components/ui";
import { LIMIT_LABEL, type LimitKind } from "@/server/saas/limits";
import { INTERVAL, INVOICE_STATUS, SUB_STATUS } from "@/server/saas/plans";
import type { SaasInterval } from "@prisma/client";

const fmt = (kind: LimitKind, v: number) =>
  kind === "storage" ? (v >= 1024 ** 3 ? `${(v / 1024 ** 3).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} GB` : `${Math.round(v / 1024 ** 2).toLocaleString("pt-BR")} MB`)
  : v.toLocaleString("pt-BR");

export function UsageBars({ rows }: { rows: { kind: LimitKind; used: number; limit: number | null }[] }) {
  return (
    <ul className="space-y-3">
      {rows.map((r) => {
        const pct = r.limit ? Math.min(100, Math.round((r.used / r.limit) * 100)) : null;
        const tone = pct === null ? "bg-brand" : pct >= 100 ? "bg-red-600" : pct >= 80 ? "bg-amber-500" : "bg-brand";
        const label = LIMIT_LABEL[r.kind];
        return (
          <li key={r.kind}>
            <div className="flex justify-between gap-2 text-sm">
              <span className="font-medium">{label[0].toUpperCase() + label.slice(1)}</span>
              <span className="text-muted">{fmt(r.kind, r.used)} {r.limit === null ? "· sem limite" : `de ${fmt(r.kind, r.limit)}`}</span>
            </div>
            {pct !== null && (
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                <div className={`h-full ${tone}`} style={{ width: `${pct}%` }} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function SubBadge({ status }: { status: keyof typeof SUB_STATUS }) {
  const tone = status === "ACTIVE" ? "green" : status === "TRIAL" ? "brand" : status === "PAST_DUE" ? "amber" : "gray";
  return <Badge tone={tone}>{SUB_STATUS[status]}</Badge>;
}

export function InvoiceBadge({ status, overdue }: { status: keyof typeof INVOICE_STATUS; overdue?: boolean }) {
  if (status === "OPEN" && overdue) return <Badge tone="red">Vencida</Badge>;
  return <Badge tone={status === "PAID" ? "green" : status === "OPEN" ? "amber" : "gray"}>{INVOICE_STATUS[status]}</Badge>;
}

export const priceLabel = (p: { priceCents: number; interval: SaasInterval }) => `${formatCurrency(p.priceCents)} / ${INTERVAL[p.interval].label.toLowerCase()}`;

export function PlanFeatures({ p }: { p: { maxStudents: number | null; maxCourses: number | null; storageMb: number | null; aiTokensMonthly: number | null; customDomain: boolean; whiteLabel: boolean; trialDays: number } }) {
  const lim = (v: number | null, s: string) => (v === null ? `${s} sem limite` : `até ${v.toLocaleString("pt-BR")} ${s}`);
  return (
    <ul className="space-y-1 text-sm text-muted">
      <li>{lim(p.maxStudents, "alunos")}</li>
      <li>{lim(p.maxCourses, "cursos")}</li>
      <li>{p.storageMb === null ? "armazenamento sem limite" : `${fmt("storage", p.storageMb * 1024 * 1024)} de armazenamento`}</li>
      <li>{p.aiTokensMonthly === null ? "IA sem limite do plano" : `IA: ${p.aiTokensMonthly.toLocaleString("pt-BR")} tokens/mês`}</li>
      <li>{p.customDomain ? "domínio próprio" : "sem domínio próprio"} · {p.whiteLabel ? "white-label" : "com a marca da plataforma"}</li>
      {p.trialDays > 0 && <li>teste de {p.trialDays} dias</li>}
    </ul>
  );
}
