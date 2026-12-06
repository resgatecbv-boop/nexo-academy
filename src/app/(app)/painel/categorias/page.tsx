import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/rbac/context";
import { listCategories } from "@/server/courses";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { CategoryRow, NewCategory } from "./forms";

export const metadata = { title: "Categorias" };

export default async function CategoriesPage() {
  const ctx = await requireAuth();
  if (!can(ctx, "categories.manage") || !ctx.companyId) redirect("/sem-permissao");
  const rows = await listCategories(ctx.companyId);
  return (
    <>
      <PageHeader title="Categorias" description="Organize os cursos da empresa. Categorias em uso não impedem a exclusão: os cursos ficam sem categoria." />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_340px]">
        <Card className="p-0">
          {rows.length === 0 ? <div className="p-4"><EmptyState title="Nenhuma categoria">Crie a primeira categoria ao lado.</EmptyState></div> : (
            <ul className="divide-y divide-line">
              {rows.map((c) => <CategoryRow key={c.id} id={c.id} name={c.name} courses={c._count.courses} />)}
            </ul>
          )}
        </Card>
        <Card className="h-fit"><h2 className="mb-3 text-lg font-semibold">Nova categoria</h2><NewCategory /></Card>
      </div>
    </>
  );
}
