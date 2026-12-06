import { requirePermission } from "@/lib/auth/current";
import { can, isOwner } from "@/lib/rbac/context";
import { getUserInCompany } from "@/server/users";
import { listAssignableRoles } from "@/server/roles";
import { formatDateTime, maskCpf } from "@/lib/format";
import { Alert, Badge, Card, PageHeader, StatusBadge } from "@/components/ui";
import { UserActions } from "./actions";

export const metadata = { title: "Usuário" };

export default async function UserPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ convite?: string }> }) {
  const ctx = await requirePermission("users.read");
  const { id } = await params;
  const sp = await searchParams;
  const m = await getUserInCompany(ctx, id);
  const u = m.user;
  const self = u.id === ctx.userId;
  const managedByPlatform = !!u.platformRoleId && !ctx.platform;
  const roles = can(ctx, "users.assign_role") ? await listAssignableRoles(ctx) : [];

  const perms = {
    update: can(ctx, "users.update") && !managedByPlatform,
    role: can(ctx, "users.assign_role") && !self && !managedByPlatform,
    suspend: can(ctx, "users.suspend") && !self && !managedByPlatform,
    invite: can(ctx, "users.create") && !u.passwordHash,
    platform: can(ctx, "platform.companies.manage") && !self,
    owner: isOwner(ctx) && !self,
  };

  return (
    <>
      <PageHeader title={u.name} description={u.email} />
      {sp.convite && <div className="mb-4"><Alert tone="success">Usuário cadastrado. O convite foi enviado por e-mail.</Alert></div>}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          <UserActions
            userId={u.id}
            perms={perms}
            profile={{ name: u.name, cpf: u.cpf, birthDate: u.birthDate, phone: u.phone, whatsapp: u.whatsapp, city: u.city, state: u.state, education: u.education, profession: u.profession, jobTitle: u.jobTitle }}
            roles={roles.map((r) => ({ id: r.id, name: r.name }))}
            currentRoleId={m.roleId}
            membershipStatus={m.status}
            userStatus={u.status}
            platformRole={u.platformRole?.key ?? ""}
          />
        </div>
        <Card className="h-fit space-y-3 text-sm">
          <h2 className="font-semibold">Resumo</h2>
          <Row k="Situação na empresa"><StatusBadge status={m.status === "SUSPENDED" ? "SUSPENDED" : u.status} /></Row>
          <Row k="Conta na plataforma"><StatusBadge status={u.status} /></Row>
          <Row k="Cargo">{m.role.name}</Row>
          {u.platformRole && <Row k="Plataforma"><Badge tone="brand">{u.platformRole.name}</Badge></Row>}
          <Row k="CPF">{maskCpf(u.cpf)}</Row>
          <Row k="E-mail confirmado">{u.emailVerifiedAt ? formatDateTime(u.emailVerifiedAt) : "Não"}</Row>
          <Row k="Verificação em 2 etapas">{u.mfaEnabled ? "Ativa" : "Inativa"}</Row>
          <Row k="Último acesso">{formatDateTime(u.lastLoginAt)}</Row>
          <Row k="Cadastro">{formatDateTime(u.createdAt)}</Row>
        </Card>
      </div>
    </>
  );
}

function Row({ k, children }: { k: string; children: React.ReactNode }) {
  return <div className="flex items-center justify-between gap-3"><span className="text-muted">{k}</span><span className="text-right">{children}</span></div>;
}
