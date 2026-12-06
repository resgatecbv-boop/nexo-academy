import Link from "next/link";
import type { Metadata } from "next";
import { verifyCertificate } from "@/server/certificates";
import { rateLimit } from "@/lib/ratelimit";
import { headers } from "next/headers";

export const metadata: Metadata = { title: "Validação de certificado", robots: { index: false } };

const fmt = (d: Date) => d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

export default async function CertificateValidation({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  let limited = false;
  try { await rateLimit(`validar:${ip}`, 60, 600_000); } catch { limited = true; }
  const c = limited ? null : await verifyCertificate(code);
  const box = "mx-auto max-w-xl px-4 py-14";
  if (limited) return <div className={box}><h1 className="text-2xl font-bold">Muitas consultas</h1><p className="mt-2 text-muted">Aguarde alguns minutos e tente novamente.</p></div>;
  if (!c) return (
    <div className={box}>
      <div className="rounded-2xl border border-red-300 bg-red-50 p-6 dark:border-red-900 dark:bg-red-950/30">
        <h1 className="text-2xl font-bold text-red-800 dark:text-red-300">Certificado não encontrado</h1>
        <p className="mt-2 text-sm">Nenhum certificado corresponde ao código <span className="font-mono">{decodeURIComponent(code).slice(0, 20)}</span>. Confira se foi digitado corretamente.</p>
      </div>
      <Link href="/validar" className="mt-4 inline-block text-brand hover:underline">Validar outro código</Link>
    </div>
  );
  const tone = c.state === "VALID" ? "border-emerald-300 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/30" : "border-red-300 bg-red-50 dark:border-red-900 dark:bg-red-950/30";
  const title = c.state === "VALID" ? "Certificado válido" : c.state === "EXPIRED" ? "Certificado vencido" : "Certificado revogado";
  return (
    <div className={box}>
      <div className={`rounded-2xl border p-6 ${tone}`}>
        <p className="text-sm font-semibold uppercase tracking-wider">{c.state === "VALID" ? "✓ Autêntico" : "⚠ Atenção"}</p>
        <h1 className="mt-1 text-2xl font-bold">{title}</h1>
        {c.state === "REVOKED" && c.revokedReason && <p className="mt-2 text-sm">Motivo: {c.revokedReason}</p>}
        {c.state === "EXPIRED" && <p className="mt-2 text-sm">O certificado foi emitido regularmente, mas o prazo de validade terminou em {fmt(c.expiresAt!)}.</p>}
      </div>
      <dl className="mt-6 space-y-3 rounded-2xl border border-line bg-surface p-6 text-sm">
        <div><dt className="text-muted">Aluno</dt><dd className="text-lg font-semibold">{c.studentName}</dd></div>
        <div><dt className="text-muted">Curso</dt><dd className="font-medium">{c.courseTitle}</dd></div>
        <div className="grid grid-cols-2 gap-3">
          <div><dt className="text-muted">Carga horária</dt><dd>{c.workloadMinutes ? `${Math.round(c.workloadMinutes / 60)} h` : "—"}</dd></div>
          <div><dt className="text-muted">Modalidade</dt><dd>{c.modality}</dd></div>
          <div><dt className="text-muted">Conclusão</dt><dd>{fmt(c.completedAt)}</dd></div>
          <div><dt className="text-muted">Validade</dt><dd>{c.expiresAt ? fmt(c.expiresAt) : "Sem vencimento"}</dd></div>
          {c.grade !== null && <div><dt className="text-muted">Aproveitamento</dt><dd>{c.grade}%</dd></div>}
          <div><dt className="text-muted">Código</dt><dd className="font-mono">{c.code}</dd></div>
        </div>
        <div><dt className="text-muted">Emitido por</dt><dd>{c.companyName}</dd></div>
      </dl>
      {c.state !== "REVOKED" && <a href={`/api/certificados/${c.code}/pdf`} className="mt-4 inline-block text-sm font-semibold text-brand hover:underline">Ver o certificado em PDF</a>}
    </div>
  );
}
