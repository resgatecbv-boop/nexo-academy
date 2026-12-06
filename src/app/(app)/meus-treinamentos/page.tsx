import Link from "next/link";
import { requirePermission } from "@/lib/auth/current";
import { formatDate } from "@/lib/format";
import { db } from "@/lib/db";
import { myMandatoryTrainings } from "@/server/corporate/compliance";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { ComplianceBadge } from "@/components/corporate-ui";

export const metadata = { title: "Treinamentos obrigatórios" };

export default async function MyTrainingsPage() {
  const ctx = await requirePermission("corporate.self");
  const rows = await myMandatoryTrainings(ctx);
  const courseIds = [...new Set(rows.flatMap((r) => r.items.map((i) => i.nextCourseId)))];
  const active = new Set((await db.enrollment.findMany({ where: { userId: ctx.userId, courseId: { in: courseIds }, status: "ACTIVE" }, select: { courseId: true } })).map((e) => e.courseId));
  return (
    <>
      <PageHeader title="Treinamentos obrigatórios" description="Exigidos pela sua função na empresa em que você trabalha, com a situação e o vencimento de cada um." />
      {rows.length === 0 ? <EmptyState title="Nenhum treinamento obrigatório">Você não está cadastrado como colaborador de uma empresa cliente.</EmptyState> : (
        <div className="space-y-4">
          {rows.map(({ employee: e, items }) => (
            <Card key={e.id} className="space-y-3">
              <div>
                <h2 className="text-lg font-semibold">{e.org.name}</h2>
                <p className="text-sm text-muted">{e.jobRole?.name ?? "Função não definida"}{e.unit ? ` · ${e.unit.name}` : ""}</p>
              </div>
              {items.length === 0 ? <p className="text-sm text-muted">Sua função não tem treinamentos obrigatórios cadastrados.</p> : (
                <ul className="divide-y divide-line">
                  {items.map((i) => (
                    <li key={i.requirementId} className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <p className="font-medium">{i.title}</p>
                        <p className="text-xs text-muted">
                          {[i.normRef, i.realizedAt ? `realizado em ${formatDate(i.realizedAt)}` : null, i.expiresAt ? `${i.status === "VENCIDO" ? "venceu" : "vence"} em ${formatDate(i.expiresAt)}` : null].filter(Boolean).join(" · ")}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <ComplianceBadge status={i.status} />
                        {active.has(i.nextCourseId) ? <Link className="text-sm font-semibold text-brand hover:underline" href={`/aprender/${i.nextCourseId}`}>Estudar</Link>
                          : i.certificateCode ? <Link className="text-sm text-brand hover:underline" href="/certificados">Certificado</Link> : null}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {items.some((i) => (i.status === "NAO_REALIZADO" || i.status === "VENCIDO") && !active.has(i.nextCourseId)) && <p className="text-sm text-muted">Treinamentos pendentes sem matrícula aguardam a liberação de uma licença pela empresa.</p>}
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
