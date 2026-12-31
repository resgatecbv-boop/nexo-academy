import { priceLabel } from "@/lib/price";
import { requireAuth } from "@/lib/auth/current";
import { coursePrice, sellableCoursesForCombo } from "@/server/commerce";
import { formatCurrency } from "@/lib/format";
import { Card, PageHeader } from "@/components/ui";
import { ComboForm } from "../combo-form";

export const metadata = { title: "Novo combo" };

export default async function NewComboPage() {
  const ctx = await requireAuth();
  const courses = await sellableCoursesForCombo(ctx);
  return (
    <>
      <PageHeader title="Novo combo" />
      <Card className="max-w-3xl"><ComboForm courses={courses.map((c) => ({ id: c.id, title: c.title, status: c.status, price: priceLabel(coursePrice(c)) }))} /></Card>
    </>
  );
}
