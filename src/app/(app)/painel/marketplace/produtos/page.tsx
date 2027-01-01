import { priceLabel } from "@/lib/price";
import Link from "next/link";
import { requirePermission } from "@/lib/auth/current";
import { formatCurrency } from "@/lib/format";
import { coursePrice } from "@/server/commerce";
import { listPartners, listProducts } from "@/server/marketplace/partners";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { ProductForm } from "@/components/marketplace-forms";

export const metadata = { title: "Produtos do marketplace" };

export default async function ProductsPage() {
  const ctx = await requirePermission("marketplace.manage");
  const [courses, partners] = await Promise.all([listProducts(ctx), listPartners(ctx)]);
  const sellers = partners.filter((p) => p.sellerStatus === "APPROVED").map((p) => ({ id: p.id, name: p.tradeName }));
  const name = (id: string | null) => partners.find((p) => p.id === id)?.tradeName;
  return (
    <>
      <PageHeader title="Produtos e comissões" description="Defina quem vende cada curso, os coprodutores e se ele pode ser divulgado por afiliados. Mentorias são do próprio mentor quando ele tem cadastro de vendedor aprovado." actions={<Link href="/painel/marketplace" className="text-sm text-brand hover:underline">← Marketplace</Link>} />
      {courses.length === 0 ? <EmptyState title="Nenhum curso cadastrado" /> : (
        <div className="space-y-3">
          {courses.map((c) => (
            <Card key={c.id} className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold">{c.title}</p>
                  <p className="text-sm text-muted">{priceLabel(coursePrice(c))} · professor {c.owner.name}</p>
                </div>
                <div className="flex flex-wrap gap-1">
                  <Badge tone={c.sellerId ? "brand" : "gray"}>{c.sellerId ? `Vendedor: ${name(c.sellerId)}` : "Produto da escola"}</Badge>
                  {c.affiliateBp != null && <Badge tone="green">Afiliados {(c.affiliateBp / 100).toLocaleString("pt-BR")}%</Badge>}
                  {c.coproducers.length > 0 && <Badge>{c.coproducers.length} coprodutor(es)</Badge>}
                </div>
              </div>
              <details><summary className="cursor-pointer text-sm text-muted">Editar divisão</summary><div className="mt-3"><ProductForm c={c} sellers={sellers} /></div></details>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
