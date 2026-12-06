import { notFound, redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { AppError } from "@/lib/errors";
import { can } from "@/lib/rbac/context";
import { formatCnpj } from "@/lib/format";
import { orgAccess, type OrgScope } from "@/server/corporate/orgs";
import { db } from "@/lib/db";
import { Alert, Badge, PageHeader } from "@/components/ui";
import { OrgTabs } from "@/components/corporate-ui";

/** Carrega a empresa cliente conferindo o escopo no servidor (404 para quem não tem acesso). */
export async function loadOrg(orgId: string) {
  const ctx = await requireAuth();
  if (!can(ctx, "corporate.manage") && !can(ctx, "corporate.admin")) redirect("/sem-permissao");
  try {
    return { ctx, s: await orgAccess(ctx, orgId) };
  } catch (e) {
    if (e instanceof AppError) notFound();
    throw e;
  }
}

export const orgWide = (s: OrgScope) => s.admin || (!s.unitId && !s.departmentId);

export async function OrgHeader({ s, path }: { s: OrgScope; path: string }) {
  const [unit, dept] = await Promise.all([
    s.unitId ? db.orgUnit.findUnique({ where: { id: s.unitId }, select: { name: true } }) : null,
    s.departmentId ? db.orgDepartment.findUnique({ where: { id: s.departmentId }, select: { name: true } }) : null,
  ]);
  const limit = [unit && `unidade ${unit.name}`, dept && `setor ${dept.name}`].filter(Boolean).join(" · ");
  return (
    <>
      <PageHeader
        title={s.org.name}
        description={[s.org.cnpj ? `CNPJ ${formatCnpj(s.org.cnpj)}` : null, limit ? `Seu acesso: ${limit}` : s.admin ? "Acesso da escola (todas as unidades)" : "Seu acesso: toda a empresa"].filter(Boolean).join(" · ")}
        actions={s.org.status !== "ACTIVE" ? <span className="self-center"><Badge tone="gray">Inativa</Badge></span> : undefined}
      />
      {s.org.status !== "ACTIVE" && <div className="mb-4"><Alert>Empresa cliente inativa: os responsáveis não acessam o portal e os avisos de vencimento estão suspensos.</Alert></div>}
      <OrgTabs orgId={s.org.id} active={path} orgWide={orgWide(s)} />
    </>
  );
}
