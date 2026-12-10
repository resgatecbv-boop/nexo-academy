import Link from "next/link";
import { headers } from "next/headers";
import { resolvePublicCompany } from "@/server/tenant";
import { INTERVAL_LABEL, publicPlans } from "@/server/subscriptions";
import { formatCurrency } from "@/lib/format";
import { EmptyState } from "@/components/ui";
import { SubscribeButton } from "@/components/subscription-forms";

export const metadata = { title: "Planos de assinatura" };

export default async function PublicPlansPage() {
  const company = await resolvePublicCompany((await headers()).get("host"));
  const plans = company ? await publicPlans(company.id) : [];
  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="text-3xl font-black tracking-tight sm:text-4xl">Assine e estude sem limites</h1>
      <p className="mt-2 text-muted">Pagamento recorrente no cartão pelo Mercado Pago. Cancele quando quiser: o acesso continua até o fim do período pago.</p>
      {plans.length === 0 ? <div className="mt-8"><EmptyState title="Nenhum plano disponível no momento"><Link href="/cursos" className="text-brand hover:underline">Ver cursos avulsos</Link></EmptyState></div> : (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {plans.map((p) => (
            <div key={p.id} className="flex flex-col rounded-2xl border border-line bg-surface p-6 shadow-sm">
              <h2 className="text-xl font-bold">{p.name}</h2>
              <p className="mt-2 text-3xl font-black">{formatCurrency(p.priceCents)}<span className="ml-1 text-sm font-normal text-muted">{INTERVAL_LABEL[p.interval]}</span></p>
              {p.description && <p className="mt-3 text-sm text-muted">{p.description}</p>}
              <ul className="mt-4 flex-1 space-y-1 text-sm">
                {p.allCourses ? <li>✓ Todos os cursos do catálogo, inclusive os novos</li> : p.courses.map((c) => <li key={c.courseId}>✓ <Link href={`/cursos/${c.course.slug}`} className="hover:text-brand">{c.course.title}</Link></li>)}
                <li>✓ Certificado ao concluir</li>
              </ul>
              <div className="mt-6"><SubscribeButton planId={p.id} /></div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
