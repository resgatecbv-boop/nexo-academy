import Link from "next/link";
import { requirePermission } from "@/lib/auth/current";
import { can } from "@/lib/rbac/context";
import { listMentors } from "@/server/mentorship/mentors";
import { listOpenGroups } from "@/server/mentorship/groups";
import { companyTz } from "@/server/mentorship/mentors";
import { tzFormat } from "@/server/mentorship/view";
import { formatCurrency } from "@/lib/format";
import { Badge, ButtonLink, Card, EmptyState, Input, PageHeader } from "@/components/ui";

export const metadata = { title: "Mentorias" };

export default async function MentoriasPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const ctx = await requirePermission("learning.self");
  const q = (await searchParams).q?.trim().slice(0, 60) || undefined;
  const [mentors, groups, tz] = await Promise.all([listMentors(ctx, q), listOpenGroups(ctx), companyTz(ctx.companyId!)]);
  const t = tzFormat(tz);
  return (
    <>
      <PageHeader
        title="Mentorias"
        description="Sessões individuais com especialistas e grupos de mentoria com encontros ao vivo."
        actions={<>
          <ButtonLink href="/mentorias/minhas" variant="secondary">Minhas mentorias</ButtonLink>
          {can(ctx, "mentorships.manage_own") && <ButtonLink href="/painel/mentoria" variant="ghost">Sou mentor</ButtonLink>}
        </>}
      />
      <form className="mb-4 flex max-w-md gap-2" role="search">
        <label htmlFor="q" className="sr-only">Buscar mentor</label>
        <Input id="q" name="q" defaultValue={q} placeholder="Buscar por nome, área ou especialidade" />
        <button className="min-h-11 rounded-lg border border-line px-4 text-sm font-semibold hover:bg-surface-2">Buscar</button>
      </form>

      <h2 className="mb-3 text-lg font-semibold">Mentores</h2>
      {mentors.length === 0 ? <EmptyState title={q ? "Nenhum mentor encontrado" : "Nenhum mentor disponível ainda"} /> : (
        <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {mentors.map((m) => {
            const from = m.packages[0];
            return (
              <Card key={m.id} className="flex flex-col gap-2">
                <Link href={`/mentorias/${m.id}`} className="text-base font-semibold hover:text-brand">{m.user.name}</Link>
                <p className="text-sm text-muted">{m.headline}</p>
                {m.specialties.length > 0 && <div className="flex flex-wrap gap-1">{m.specialties.slice(0, 4).map((s) => <Badge key={s}>{s}</Badge>)}</div>}
                <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-2 text-sm">
                  <span className="text-muted">
                    {m.ratingCount > 0 ? `★ ${m.ratingAvg!.toFixed(1)} (${m.ratingCount})` : "Sem avaliações"} · {m.sessionMinutes} min
                  </span>
                  {from && <span className="font-semibold">{from.priceCents === 0 ? "Sessão grátis" : `a partir de ${formatCurrency(from.priceCents)}`}</span>}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <h2 className="mb-3 text-lg font-semibold">Grupos com inscrições abertas</h2>
      {groups.length === 0 ? <EmptyState title="Nenhum grupo com inscrições abertas" /> : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {groups.map((g) => (
            <Card key={g.id} className="flex flex-col gap-2">
              <Link href={`/mentorias/grupos/${g.id}`} className="text-base font-semibold hover:text-brand">{g.title}</Link>
              <p className="text-sm text-muted">com {g.mentor.user.name} · {g._count.sessions} encontro{g._count.sessions === 1 ? "" : "s"}</p>
              {g.sessions[0] && <p className="text-sm">Próximo encontro: {t.dt(g.sessions[0].startsAt)}</p>}
              <div className="mt-auto flex items-center justify-between pt-2 text-sm">
                <Badge tone={g.seatsLeft > 0 ? "green" : "amber"}>{g.seatsLeft > 0 ? `${g.seatsLeft} vaga${g.seatsLeft === 1 ? "" : "s"}` : "Lotado"}</Badge>
                <span className="font-semibold">{g.priceCents === 0 ? "Gratuito" : formatCurrency(g.priceCents)}</span>
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
