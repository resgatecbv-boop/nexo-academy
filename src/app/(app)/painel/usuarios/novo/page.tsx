import { requirePermission } from "@/lib/auth/current";
import { listAssignableRoles } from "@/server/roles";
import { Card, PageHeader } from "@/components/ui";
import { NewUserForm } from "./form";

export const metadata = { title: "Cadastrar usuário" };

export default async function NewUserPage() {
  const ctx = await requirePermission("users.create");
  const roles = await listAssignableRoles(ctx);
  return (
    <>
      <PageHeader title="Cadastrar usuário" description="A pessoa recebe um convite por e-mail para criar a própria senha." />
      <Card className="max-w-xl"><NewUserForm roles={roles.map((r) => ({ id: r.id, name: r.name }))} /></Card>
    </>
  );
}
