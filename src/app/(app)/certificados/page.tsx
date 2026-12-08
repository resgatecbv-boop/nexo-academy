import Link from "next/link";
import { requireAuth } from "@/lib/auth/current";
import { certificateState, myCertificates } from "@/server/certificates";
import { formatDate } from "@/lib/format";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui";

export const metadata = { title: "Meus certificados" };

export default async function MyCertificatesPage() {
  const ctx = await requireAuth();
  const rows = await myCertificates(ctx);
  const soon = Date.now() + 60 * 86_400_000;
  return (
    <>
      <PageHeader title="Meus certificados" description="Cada certificado tem um código e um QR Code para validação pública." />
      {rows.length === 0 ? <EmptyState title="Nenhum certificado ainda">Ao concluir um curso que emite certificado, ele aparece aqui. <Link href="/aprender" className="text-brand hover:underline">Ir para meus cursos</Link></EmptyState> : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {rows.map((c) => {
            const st = certificateState(c);
            return (
              <Card key={c.id} className="flex flex-col gap-2 border-t-4 border-t-brand">
                <div className="flex items-start justify-between gap-2">
                  <div><p className="text-xs font-bold uppercase tracking-widest text-brand">Certificado de conclusão</p><h2 className="mt-2 font-semibold">{c.courseTitle}</h2></div>
                  {st === "VALID" ? (c.expiresAt && c.expiresAt.getTime() < soon ? <Badge tone="amber">Vence em breve</Badge> : <Badge tone="green">Válido</Badge>) : st === "EXPIRED" ? <Badge tone="red">Vencido</Badge> : <Badge tone="red">Revogado</Badge>}
                </div>
                <p className="text-sm text-muted">Concluído em {formatDate(c.completedAt)}{c.workloadMinutes ? ` · ${Math.round(c.workloadMinutes / 60)} h` : ""}{c.grade !== null ? ` · ${c.grade}%` : ""}</p>
                <p className="text-sm">{c.expiresAt ? `Validade: ${formatDate(c.expiresAt)}` : "Sem vencimento"}</p>
                <p className="font-mono text-sm">{c.code}</p>
                <div className="mt-auto flex flex-wrap gap-4 pt-2 text-sm font-semibold">
                  {st !== "REVOKED" && <a href={`/api/certificados/${c.code}/pdf`} className="text-brand hover:underline">Baixar PDF</a>}
                  <Link href={`/validar/${c.code}`} className="text-brand hover:underline">Página de validação</Link>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
