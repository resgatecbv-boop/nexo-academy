import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/rbac/context";
import { formatDateTime } from "@/lib/format";
import { listBroadcasts, pushPublicKey } from "@/server/notifications";
import { Alert, Card, EmptyState, PageHeader, Table, Td, Th } from "@/components/ui";
import { BroadcastForm } from "@/components/notifications";

export const metadata = { title: "Enviar avisos" };

export default async function BroadcastsPage() {
  const ctx = await requireAuth();
  if (!can(ctx, "notifications.send")) redirect("/sem-permissao");
  const [rows, courses, devices] = await Promise.all([
    listBroadcasts(ctx),
    db.course.findMany({ where: { companyId: ctx.companyId!, isTemplate: false, status: "PUBLISHED" }, orderBy: { title: "asc" }, select: { id: true, title: true } }),
    db.pushDevice.count({ where: { companyId: ctx.companyId! } }),
  ]);
  return (
    <>
      <PageHeader title="Enviar avisos" description="O aviso aparece no sininho de cada aluno e chega como notificação no celular de quem ativou." />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,420px)_1fr]">
        <Card className="space-y-3">
          {!pushPublicKey() && <Alert>As notificações no celular ainda não estão ligadas no servidor. Os avisos aparecem no sininho normalmente.</Alert>}
          <p className="text-sm text-muted">{devices} aparelho(s) com notificações ativadas.</p>
          <BroadcastForm courses={courses} />
        </Card>
        <div className="min-w-0">
          {rows.length === 0 ? <EmptyState title="Nenhum aviso enviado ainda" /> : (
            <Table>
              <thead><tr><Th>Aviso</Th><Th>Para</Th><Th>Lidos</Th><Th>Enviado</Th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <Td><p className="font-medium">{r.title}</p><p className="text-xs text-muted">{r.body}</p></Td>
                    <Td>{r.courseTitle ?? "Toda a escola"}</Td>
                    <Td>{r.readCount} de {r.recipients}</Td>
                    <Td><span className="whitespace-nowrap">{formatDateTime(r.createdAt)}</span><p className="text-xs text-muted">{r.author.name}</p></Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </div>
      </div>
    </>
  );
}
