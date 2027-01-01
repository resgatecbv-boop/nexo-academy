import { priceLabel } from "@/lib/price";
import Link from "next/link";
import { headers } from "next/headers";
import type { Metadata } from "next";
import { resolvePublicCompany } from "@/server/tenant";
import { comboPage, coursePrice } from "@/server/commerce";
import { AppError } from "@/lib/errors";
import { formatCurrency } from "@/lib/format";
import { paymentsAvailable } from "@/lib/payments";
import { Alert } from "@/components/ui";
import { CourseCover } from "@/components/course-card";
import { BuyButtons } from "../../cursos/buy";

export const metadata: Metadata = { title: "Combo de cursos" };

export default async function ComboPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ adicionado?: string }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const company = await resolvePublicCompany((await headers()).get("host"));
  let combo: Awaited<ReturnType<typeof comboPage>> | null = null;
  try { if (company) combo = await comboPage(company.id, slug); } catch (e) { if (!(e instanceof AppError)) throw e; }
  if (!combo) return <div className="mx-auto max-w-3xl px-4 py-16 text-center"><h1 className="text-2xl font-bold">Combo não encontrado</h1><Link href="/cursos" className="mt-4 inline-block text-brand hover:underline">Ver cursos</Link></div>;
  const list = combo.courses.reduce((s, c) => s + (coursePrice(c.course) ?? 0), 0);
  return (
    <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 lg:grid-cols-[1fr_360px]">
      <div className="min-w-0">
        <Link href="/cursos" className="text-sm text-brand hover:underline">← Todos os cursos</Link>
        <p className="mt-4 text-sm font-semibold uppercase tracking-wider text-brand">Combo · {combo.courses.length} cursos</p>
        <h1 className="mt-1 text-3xl font-extrabold tracking-tight">{combo.title}</h1>
        <div className="mt-6"><CourseCover title={combo.title} label="Combo" /></div>
        {combo.description && <p className="mt-6 whitespace-pre-line leading-relaxed">{combo.description}</p>}
        <h2 className="mt-8 text-xl font-bold">Cursos incluídos</h2>
        <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-surface">
          {combo.courses.map((c) => (
            <li key={c.courseId} className="flex items-center justify-between gap-3 px-4 py-3">
              <div><Link href={`/cursos/${c.course.slug}`} className="font-medium hover:text-brand">{c.course.title}</Link>{c.course.subtitle && <p className="text-sm text-muted">{c.course.subtitle}</p>}</div>
              <span className="shrink-0 text-sm text-muted">{priceLabel(coursePrice(c.course))}</span>
            </li>
          ))}
        </ul>
      </div>
      <aside className="lg:sticky lg:top-6 lg:self-start">
        <div className="rounded-2xl border border-line bg-surface p-5 shadow-sm">
          {list > combo.priceCents && <p className="text-sm text-muted">Separados: <s>{formatCurrency(list)}</s></p>}
          <p className="text-3xl font-bold">{formatCurrency(combo.priceCents)}</p>
          {list > combo.priceCents && <p className="text-sm font-medium text-emerald-700 dark:text-emerald-400">Economia de {formatCurrency(list - combo.priceCents)}</p>}
          {sp.adicionado && <div className="mt-3"><Alert tone="success">Combo adicionado ao carrinho. <Link href="/carrinho" className="font-semibold underline">Ver carrinho</Link></Alert></div>}
          <div className="mt-4"><BuyButtons comboId={combo.id} back={`/combos/${combo.slug}`} free={false} paymentsOn={paymentsAvailable()} /></div>
        </div>
      </aside>
    </div>
  );
}
