import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/rbac/context";
import { KIND_RULES, listLibrary } from "@/server/media";
import { signedFileUrl } from "@/lib/signed-url";
import { formatDate } from "@/lib/format";
import { Badge, EmptyState, PageHeader, Table, Td, Th } from "@/components/ui";
import { DeleteAsset } from "./forms";

export const metadata = { title: "Biblioteca de arquivos" };

const STATUS = { UPLOADING: ["Enviando", "amber"], PROCESSING: ["Processando", "amber"], READY: ["Pronto", "green"], FAILED: ["Falhou", "red"] } as const;

function size(n: number) {
  return n > 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} GB` : n > 1024 ** 2 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
}

export default async function LibraryPage({ searchParams }: { searchParams: Promise<{ tipo?: string }> }) {
  const ctx = await requireAuth();
  if (!can(ctx, "courses.manage_all") && !can(ctx, "courses.manage_own")) redirect("/sem-permissao");
  const { tipo } = await searchParams;
  const rows = await listLibrary(ctx, tipo);
  const kinds = Object.entries(KIND_RULES).filter(([k]) => k !== "OTHER");
  return (
    <>
      <PageHeader title="Biblioteca de arquivos" description={can(ctx, "courses.manage_all") ? "Todos os arquivos enviados na empresa. Os arquivos são privados e só abrem por links temporários." : "Arquivos que você enviou. Os arquivos são privados e só abrem por links temporários."} />
      <nav className="mb-4 flex flex-wrap gap-2" aria-label="Filtrar por tipo">
        <Link href="/painel/biblioteca" className={`rounded-full border px-3 py-1 text-sm ${!tipo ? "border-brand bg-brand-soft text-brand-strong" : "border-line"}`}>Todos</Link>
        {kinds.map(([k, r]) => (
          <Link key={k} href={`/painel/biblioteca?tipo=${k}`} className={`rounded-full border px-3 py-1 text-sm ${tipo === k ? "border-brand bg-brand-soft text-brand-strong" : "border-line"}`}>{r.label}</Link>
        ))}
      </nav>
      {rows.length === 0 ? <EmptyState title="Nenhum arquivo">Os arquivos são enviados pelo editor de aulas e aparecem aqui.</EmptyState> : (
        <Table>
          <thead><tr><Th>Arquivo</Th><Th>Tipo</Th><Th>Tamanho</Th><Th>Situação</Th><Th>Em uso</Th><Th>Enviado</Th><Th><span className="sr-only">Ações</span></Th></tr></thead>
          <tbody>
            {rows.map((a) => {
              const [label, tone] = STATUS[a.status];
              return (
                <tr key={a.id}>
                  <Td className="max-w-xs">
                    {a.status === "READY"
                      ? <a href={signedFileUrl(a.id, "original", ctx.userId, 600)} target="_blank" rel="noopener" className="break-all font-medium hover:text-brand">{a.originalName}</a>
                      : <span className="break-all font-medium">{a.originalName}</span>}
                    {a.pageCount ? <div className="text-xs text-muted">{a.pageCount} página(s)</div> : null}
                    {a.conversionNotes && <div className="text-xs text-muted">{a.conversionNotes}</div>}
                    {a.error && <div className="text-xs text-red-700 dark:text-red-400">{a.error}</div>}
                  </Td>
                  <Td>{KIND_RULES[a.kind].label}</Td>
                  <Td>{size(Number(a.sizeBytes))}</Td>
                  <Td><Badge tone={tone}>{label}</Badge></Td>
                  <Td>{a._count.items ? `${a._count.items} aula(s)` : "Não"}</Td>
                  <Td><div>{formatDate(a.createdAt)}</div><div className="text-xs text-muted">{a.uploadedBy?.name}</div></Td>
                  <Td>{!a._count.items && <DeleteAsset id={a.id} name={a.originalName} />}</Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      )}
    </>
  );
}
