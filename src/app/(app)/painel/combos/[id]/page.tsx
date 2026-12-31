import { priceLabel } from "@/lib/price";
import Link from "next/link";
import { requireAuth } from "@/lib/auth/current";
import { coursePrice, getCombo, sellableCoursesForCombo } from "@/server/commerce";
import { formatCurrency } from "@/lib/format";
import { Alert, Card, PageHeader } from "@/components/ui";
import { ComboForm } from "../combo-form";

export const metadata = { title: "Editar combo" };

export default async function EditComboPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ salvo?: string }> }) {
  const ctx = await requireAuth();
  const { id } = await params;
  const [combo, courses, sp] = await Promise.all([getCombo(ctx, id), sellableCoursesForCombo(ctx), searchParams]);
  return (
    <>
      <Link href="/painel/combos" className="text-sm text-brand hover:underline">← Combos</Link>
      <PageHeader title={combo.title} actions={combo.status === "ACTIVE" && <Link href={`/combos/${combo.slug}`} className="text-sm text-brand hover:underline">Ver página de vendas</Link>} />
      {sp.salvo && <div className="mb-4 max-w-3xl"><Alert tone="success">Combo salvo.</Alert></div>}
      <Card className="max-w-3xl">
        <ComboForm combo={{ id: combo.id, title: combo.title, description: combo.description, status: combo.status, price: (combo.priceCents / 100).toFixed(2).replace(".", ","), courseIds: combo.courses.map((c) => c.courseId) }}
          courses={courses.map((c) => ({ id: c.id, title: c.title, status: c.status, price: priceLabel(coursePrice(c)) }))} />
      </Card>
    </>
  );
}
