import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/rbac/context";
import { learningBrand } from "@/server/learning-brand";
import { catalog } from "@/server/learning";
import { LEVELS, MODALITIES } from "@/server/courses";
import { formatCurrency } from "@/lib/format";
import { Badge, Card, EmptyState } from "@/components/ui";
import { imageUrl } from "@/server/sales-images";
import { CourseCover } from "@/components/course-card";
import { EnrollButton } from "./enroll";

export const metadata = { title: "Catálogo de cursos" };

export default async function CatalogPage() {
  const ctx = await requireAuth();
  if (!ctx.companyId || !can(ctx, "learning.self")) redirect("/sem-permissao");
  const [rows,brand] = await Promise.all([catalog(ctx),learningBrand(ctx.companyId)]);
  const groups=brand.groupByCategory ? Array.from(new Set(rows.map(c=>c.category?.name ?? "Outros cursos"))) : ["Todos os cursos"];
  return (
    <>
      <section className="mb-8 rounded-3xl bg-[linear-gradient(115deg,#161315,#72310f)] p-7 text-white sm:p-12"><p className="text-xs font-bold uppercase tracking-[.2em] text-orange-300">Nexo Academy · Explore</p><h1 className="mt-3 text-3xl font-black sm:text-5xl">Sua próxima conquista começa aqui.</h1><p className="mt-3 max-w-xl text-white/80">Descubra cursos gratuitos e pagos, escolha sua formação e avance no seu ritmo.</p><Link href="/aprender" className="mt-5 inline-flex rounded-xl border border-white/30 px-4 py-2 text-sm font-bold hover:bg-white/10">Minha biblioteca →</Link></section>
      {rows.length === 0 ? <EmptyState title="Nenhum curso publicado">Quando a empresa publicar cursos, eles aparecerão aqui.</EmptyState> : (
        <div className="space-y-8">{groups.map(category => <section key={category}><h2 className="mb-4 text-xl font-bold">{category}</h2><div className="grid auto-cols-[minmax(260px,32%)] grid-flow-col gap-4 overflow-x-auto pb-4 [scroll-snap-type:x_mandatory]">
          {rows.filter(c => !brand.groupByCategory || (c.category?.name ?? "Outros cursos") === category).map((c) => {
            const price = c.promoPriceCents ?? c.priceCents;
            return (
              <Card key={c.id} className="flex min-w-0 flex-col [scroll-snap-align:start]">
                <CourseCover title={c.title} label={category} image={imageUrl("curso", c.id, c.coverKey, c.coverVersion)} className="mb-3" />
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
        </div></section>)}</div>
      )}
    </>
  );
}
