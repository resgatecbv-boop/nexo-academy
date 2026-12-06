import { requirePermission } from "@/lib/auth/current";
import { effectivePermissions, isOwner } from "@/lib/rbac/context";
import { Card, PageHeader } from "@/components/ui";
import { createRoleAction } from "@/app/actions/admin";
import { RoleForm } from "../role-form";
import { permissionGroups } from "../groups";

export const metadata = { title: "Novo cargo" };

export default async function NewRolePage() {
  const ctx = await requirePermission("roles.manage");
  const mine = effectivePermissions(ctx);
  const groups = permissionGroups((p) => isOwner(ctx) || mine.has(p), false);
  return (
    <>
      <PageHeader title="Novo cargo" description="Você só pode conceder permissões que também possui." />
      <Card className="max-w-3xl">
        <RoleForm action={createRoleAction} groups={groups} initial={{ name: "", description: "", permissions: ["learning.self"] }} submitLabel="Criar cargo" />
      </Card>
    </>
  );
}
