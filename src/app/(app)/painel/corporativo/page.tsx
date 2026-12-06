import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/rbac/context";
import { myOrgs } from "@/server/corporate/orgs";
import { Badge, ButtonLink, Card, EmptyState, PageHeader } from "@/components/ui";

export const metadata = { title: "Portal da empresa" };

export default async function CorporatePortalIndex() {
  const ctx = await requireAuth();
  const admin = can(ctx, "corporate.admin");
  if (!admin && !can(ctx, "corporate.manage")) redirect("/sem-permissao");
  const orgs = await myOrgs(ctx);
  if (!admin && orgs.length === 1) redirect(`/painel/corporativo/${orgs[0].id}`);
  return (
    <>
      <PageHeader title="Portal da empresa" description="Colaboradores, matriz de treinamentos, licenças e controle de validade das empresas clientes."
        actions={admin ? <ButtonLink href="/painel/empresas-clientes" variant="secondary">Gerenciar empresas clientes</ButtonLink> : undefined} />
      {orgs.length === 0 ? (
        <EmptyState title="Nenhuma empresa vinculada">{admin ? "Cadastre a primeira empresa cliente em Empresas clientes." : "Você ainda não foi nomeado responsável por nenhuma empresa. Fale com a escola."}</EmptyState>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {orgs.map((o) => (
            <Link key={o.id} href={`/painel/corporativo/${o.id}`} className="block">
              <Card className="h-full hover:border-brand">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="font-semibold">{o.name}</h2>
                  {o.status !== "ACTIVE" && <Badge tone="gray">Inativa</Badge>}
                </div>
                <p className="mt-1 text-sm text-muted">{o._count.employees} colaborador(es) ativo(s)</p>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
