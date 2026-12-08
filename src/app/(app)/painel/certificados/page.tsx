import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/rbac/context";
import { certificateState, listCertificates } from "@/server/certificates";
import { formatDate } from "@/lib/format";
import { Badge, ButtonLink, Card, EmptyState, Input, PageHeader, Table, Td, Th } from "@/components/ui";
import { RevokeForm } from "./revoke";

export const metadata = { title: "Certificados" };
const FILTERS = [["", "Todos"], ["vencendo", "Vencem em 60 dias"], ["vencidos", "Vencidos"], ["revogados", "Revogados"]] as const;

export default async function CertificatesAdmin({ searchParams }: { searchParams: Promise<{ q?: string; f?: string }> }) {
  const ctx = await requireAuth();
  if (!can(ctx, "certificates.manage")) redirect("/sem-permissao");
  const sp = await searchParams;
  const rows = await listCertificates(ctx, { q: sp.q?.slice(0, 80), filter: sp.f });
  return (
    <>
      <PageHeader title="Certificados" description="Emitidos automaticamente quando o aluno cumpre todos os requisitos do curso." actions={<ButtonLink variant="secondary" href="/painel/certificados/configuracoes">Modelo do certificado</ButtonLink>} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">{[{label:"Resultados",value:rows.length},{label:"Válidos",value:rows.filter(c=>certificateState(c)==="VALID").length},{label:"Vencidos",value:rows.filter(c=>certificateState(c)==="EXPIRED").length},{label:"Revogados",value:rows.filter(c=>certificateState(c)==="REVOKED").length}].map(k=><Card key={k.label}><p className="text-xs text-muted">{k.label}</p><p className="mt-2 text-3xl font-bold">{k.value}</p></Card>)}</div>
      <nav className="mb-3 flex flex-wrap gap-2">
        {FILTERS.map(([k, l]) => <Link key={k} href={`/painel/certificados${k ? `?f=${k}` : ""}`} className={`rounded-full border px-3 py-1 text-sm ${(sp.f ?? "") === k ? "border-brand bg-brand-soft text-brand-strong" : "border-line hover:bg-surface-2"}`}>{l}</Link>)}
      </nav>
      <form className="mb-4 flex max-w-lg gap-2" role="search">
        {sp.f && <input type="hidden" name="f" value={sp.f} />}
        <Input name="q" placeholder="Aluno, curso ou código" defaultValue={sp.q} aria-label="Buscar" />
        <button className="min-h-11 rounded-lg border border-line px-4 text-sm font-medium hover:bg-surface-2">Buscar</button>
      </form>
      {rows.length === 0 ? <EmptyState title="Nenhum certificado encontrado" /> : (
        <Table>
          <thead><tr><Th>Aluno</Th><Th>Curso</Th><Th>Emissão</Th><Th>Validade</Th><Th>Situação</Th><Th><span className="sr-only">Ações</span></Th></tr></thead>
          <tbody>
            {rows.map((c) => {
              const st = certificateState(c);
              return (
                <tr key={c.id}>
                  <Td><div className="font-medium">{c.studentName}</div><a href={`/validar/${c.code}`} className="font-mono text-xs text-brand hover:underline">{c.code}</a></Td>
                  <Td>{c.courseTitle}</Td>
                  <Td>{formatDate(c.issuedAt)}</Td>
                  <Td>{c.expiresAt ? formatDate(c.expiresAt) : "—"}</Td>
                  <Td>{st === "VALID" ? <Badge tone="green">Válido</Badge> : st === "EXPIRED" ? <Badge tone="amber">Vencido</Badge> : <Badge tone="red">Revogado</Badge>}{c.revokedReason && <div className="text-xs text-muted">{c.revokedReason}</div>}</Td>
                  <Td><div className="flex flex-col items-start gap-1"><a href={`/api/certificados/${c.code}/pdf`} className="text-sm text-brand hover:underline">PDF</a>{c.status === "VALID" && <RevokeForm id={c.id} />}</div></Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      )}
    </>
  );
}
