import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/rbac/context";
import { listCoupons } from "@/server/commerce";
import { formatCurrency, formatDate } from "@/lib/format";
import { toggleCouponAction } from "@/app/actions/commerce";
import { Badge, Card, EmptyState, PageHeader, Table, Td, Th } from "@/components/ui";
import { CouponForm } from "./form";

export const metadata = { title: "Cupons" };

export default async function CouponsPage() {
  const ctx = await requireAuth();
  if (!can(ctx, "sales.manage")) redirect("/sem-permissao");
  const rows = await listCoupons(ctx);
  const t = new Date();
  return (
    <>
      <PageHeader title="Cupons de desconto" description="O desconto é validado no servidor no momento da compra. O uso só é contado quando o pagamento é confirmado." />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_360px]">
        <div className="min-w-0">
          {rows.length === 0 ? <EmptyState title="Nenhum cupom criado" /> : (
            <Table>
              <thead><tr><Th>Código</Th><Th>Desconto</Th><Th>Usos</Th><Th>Validade</Th><Th>Situação</Th><Th><span className="sr-only">Ações</span></Th></tr></thead>
              <tbody>
                {rows.map((c) => {
                  const expired = !!c.validUntil && c.validUntil < t;
                  const exhausted = c.maxUses !== null && c.usedCount >= c.maxUses;
                  return (
                    <tr key={c.id}>
                      <Td className="font-mono font-semibold">{c.code}</Td>
                      <Td>{c.type === "PERCENT" ? `${c.value}%` : formatCurrency(c.value)}{c.minSubtotalCents ? <div className="text-xs text-muted">mín. {formatCurrency(c.minSubtotalCents)}</div> : null}</Td>
                      <Td>{c.usedCount}{c.maxUses !== null ? ` de ${c.maxUses}` : ""}</Td>
                      <Td>{c.validFrom || c.validUntil ? `${c.validFrom ? formatDate(c.validFrom) : "…"} a ${c.validUntil ? formatDate(c.validUntil) : "…"}` : "Sem prazo"}</Td>
                      <Td>{!c.active ? <Badge>Desativado</Badge> : expired ? <Badge tone="amber">Expirado</Badge> : exhausted ? <Badge tone="amber">Esgotado</Badge> : <Badge tone="green">Ativo</Badge>}</Td>
                      <Td>
                        <form action={toggleCouponAction}>
                          <input type="hidden" name="id" value={c.id} /><input type="hidden" name="active" value={c.active ? "0" : "1"} />
                          <button className="min-h-9 rounded-lg px-2 text-sm text-brand hover:bg-surface-2">{c.active ? "Desativar" : "Ativar"}</button>
                        </form>
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}
        </div>
        <Card className="h-fit"><h2 className="mb-3 text-lg font-semibold">Novo cupom</h2><CouponForm /></Card>
      </div>
    </>
  );
}
