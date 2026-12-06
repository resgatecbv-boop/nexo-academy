import { requirePermission } from "@/lib/auth/current";
import { can, effectivePermissions, isOwner } from "@/lib/rbac/context";
import { getRole } from "@/server/roles";
import { Alert, Card, PageHeader } from "@/components/ui";
import { deleteRoleAction, updateRoleAction } from "@/app/actions/admin";
import { RoleForm } from "../role-form";
import { permissionGroups } from "../groups";
import { DeleteRole } from "./delete";

export const metadata = { title: "Cargo" };

export default async function RolePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ criado?: string }> }) {
  const ctx = await requirePermission("roles.read");
  const { id } = await params;
  const sp = await searchParams;
  const role = await getRole(ctx, id);
  const mine = effectivePermissions(ctx);
  const editable = role.isSystem
    ? can(ctx, "platform.roles.manage") && role.key !== "owner"
    : can(ctx, "roles.manage") && (ctx.membership?.roleId !== role.id || !!ctx.platform);
  const groups = permissionGroups((p) => isOwner(ctx) || mine.has(p), role.scope === "PLATFORM");

  return (
    <>
      <PageHeader title={role.name} description={role.isSystem ? "Cargo padrão do sistema, compartilhado por todas as empresas." : "Cargo personalizado desta empresa."} />
      {sp.criado && <div className="mb-4"><Alert tone="success">Cargo criado.</Alert></div>}
      {!editable && <div className="mb-4"><Alert>{role.isSystem ? "Cargos padrão só podem ser alterados pela administração da plataforma." : "Você pode consultar, mas não alterar este cargo."}</Alert></div>}
      {role.isSystem && editable && <div className="mb-4"><Alert>Atenção: alterações neste cargo padrão afetam todas as empresas.</Alert></div>}
      <Card className="max-w-3xl">
        <RoleForm action={updateRoleAction} roleId={role.id} groups={groups} readOnly={!editable}
          initial={{ name: role.name, description: role.description ?? "", permissions: role.permissions }} submitLabel="Salvar cargo" />
      </Card>
      {!role.isSystem && can(ctx, "roles.manage") && <div className="mt-4 max-w-3xl"><DeleteRole roleId={role.id} action={deleteRoleAction} /></div>}
    </>
  );
}
