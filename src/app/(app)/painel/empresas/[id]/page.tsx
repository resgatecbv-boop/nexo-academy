import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/rbac/context";
import { getCompany } from "@/server/companies";
import { Alert, Card, PageHeader, StatusBadge } from "@/components/ui";
import { CompanyEditor } from "./editor";

export const metadata = { title: "Empresa" };

export default async function CompanyPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ criada?: string }> }) {
  const ctx = await requireAuth();
  if (!can(ctx, "platform.companies.manage")) redirect("/sem-permissao");
  const { id } = await params;
  const sp = await searchParams;
  const c = await getCompany(ctx, id);
  return (
    <>
      <PageHeader title={c.name} description={<span className="inline-flex items-center gap-2">Situação: <StatusBadge status={c.status} /></span>} />
      {sp.criada && <div className="mb-4"><Alert tone="success">Empresa criada. Para editar a identidade visual dela, selecione-a como empresa ativa no topo da página.</Alert></div>}
      <Card className="max-w-3xl">
        <CompanyEditor company={c} isActive={c.id === ctx.companyId} />
      </Card>
    </>
  );
}
