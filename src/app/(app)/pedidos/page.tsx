import Link from "next/link";
import { requireAuth } from "@/lib/auth/current";
import { myOrders } from "@/server/commerce";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { EmptyState, PageHeader, Table, Td, Th } from "@/components/ui";
import { OrderStatusBadge } from "@/components/order-status";

export const metadata = { title: "Meus pedidos" };

export default async function MyOrdersPage() {
  const ctx = await requireAuth();
  const rows = await myOrders(ctx);
  return (
    <>
      <PageHeader title="Meus pedidos" />
      {rows.length === 0 ? <EmptyState title="Nenhum pedido ainda"><Link href="/cursos" className="text-brand hover:underline">Conhecer os cursos</Link></EmptyState> : (
        <Table>
          <thead><tr><Th>Pedido</Th><Th>Itens</Th><Th>Total</Th><Th>Situação</Th><Th>Data</Th></tr></thead>
          <tbody>
            {rows.map((o) => (
              <tr key={o.id}>
                <Td><Link href={`/pedidos/${o.id}`} className="font-medium text-brand hover:underline">Nº {o.number}</Link></Td>
                <Td className="max-w-xs">{o.items.map((i) => i.title).join(", ")}</Td>
                <Td>{formatCurrency(o.totalCents)}</Td>
                <Td><OrderStatusBadge status={o.status} /></Td>
                <Td>{formatDateTime(o.createdAt)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </>
  );
}
