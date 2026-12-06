import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/rbac/context";
import { catalog } from "@/server/learning";
import { LEVELS, MODALITIES } from "@/server/courses";
import { formatCurrency } from "@/lib/format";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { EnrollButton } from "./enroll";

export const metadata = { title: "Catálogo de cursos" };

export default async function CatalogPage() {
  const ctx = await requireAuth();
  if (!can(ctx, "learning.self")) redirect("/sem-permissao");
  const rows = await catalog(ctx);
  return (
    <>
      <PageHeader title="Catálogo" description="Cursos publicados pela empresa. Os gratuitos podem ser iniciados agora; os pagos são comprados pela página do curso." />
      {rows.length === 0 ? <EmptyState title="Nenhum curso publicado">Quando a empresa publicar cursos, eles aparecerão aqui.</EmptyState> : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((c) => {
            const price = c.promoPriceCents ?? c.priceCents;
            return (
              <Card key={c.id} className="flex flex-col">
                <div className="mb-3 flex flex-wrap gap-1.5">
                  <Badge tone="brand">{MODALITIES[c.modality]}</Badge>
                  <Badge>{LEVELS[c.level]}</Badge>
                  {c.category && <Badge>{c.category.name}</Badge>}
                </div>
                <h2 className="font-semibold leading-snug">{c.title}</h2>
                {c.subtitle && <p className="mt-1 text-sm text-muted">{c.subtitle}</p>}
                <p className="mt-2 text-xs text-muted">{c._count.lessons} aula(s){c.workloadMinutes ? ` · ${Math.round(c.workloadMinutes / 60)} h` : ""} · {c.owner.name}</p>
                <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-4">
                  <span className="font-semibold">
                    {price ? <>{c.promoPriceCents != null && <s className="mr-1 text-xs font-normal text-muted">{formatCurrency(c.priceCents)}</s>}{formatCurrency(price)}</> : "Gratuito"}
                  </span>
                  {c.enrolled ? <Link href={`/aprender/${c.id}`} className="text-sm font-semibold text-brand hover:underline">Ir para o curso →</Link>
                    : !c.open ? <span className="text-sm text-muted">Matrículas encerradas</span>
                    : price ? <Link href={`/cursos/${c.slug}`} className="text-sm font-semibold text-brand hover:underline">Ver curso e comprar →</Link>
                    : <EnrollButton courseId={c.id} />}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}
