import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/rbac/context";
import { coursePrice, listCombos } from "@/server/commerce";
import { formatCurrency } from "@/lib/format";
import { Badge, ButtonLink, EmptyState, PageHeader, Table, Td, Th } from "@/components/ui";

export const metadata = { title: "Combos" };

export default async function CombosPage() {
  const ctx = await requireAuth();
  if (!can(ctx, "sales.manage")) redirect("/sem-permissao");
  const rows = await listCombos(ctx);
  return (
    <>
      <PageHeader title="Combos de cursos" description="Pacotes vendidos com preço próprio. Ao comprar, o aluno recebe matrícula em todos os cursos do combo." actions={<ButtonLink href="/painel/combos/novo">Novo combo</ButtonLink>} />
      {rows.length === 0 ? <EmptyState title="Nenhum combo criado" /> : (
        <Table>
          <thead><tr><Th>Combo</Th><Th>Cursos</Th><Th>Preço</Th><Th>Vendas</Th><Th>Situação</Th></tr></thead>
          <tbody>
            {rows.map((k) => {
              const list = k.courses.reduce((s, c) => s + (coursePrice(c.course) ?? 0), 0);
              return (
                <tr key={k.id}>
                  <Td><Link href={`/painel/combos/${k.id}`} className="font-medium hover:text-brand">{k.title}</Link></Td>
                  <Td className="max-w-sm text-sm">{k.courses.map((c) => c.course.title).join(", ")}</Td>
                  <Td>{formatCurrency(k.priceCents)}{list > k.priceCents && <div className="text-xs text-muted">separados: {formatCurrency(list)}</div>}</Td>
                  <Td>{k._count.orderItems}</Td>
                  <Td><Badge tone={k.status === "ACTIVE" ? "green" : k.status === "DRAFT" ? "amber" : "gray"}>{k.status === "ACTIVE" ? "À venda" : k.status === "DRAFT" ? "Rascunho" : "Arquivado"}</Badge></Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      )}
    </>
  );
}
