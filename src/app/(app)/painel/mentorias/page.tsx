import Link from "next/link";
import { requirePermission } from "@/lib/auth/current";
import { listMentorsAdmin, MENTOR_STATUS } from "@/server/mentorship/mentors";
import { mentorStatusAction } from "@/app/actions/mentorship";
import { Badge, EmptyState, PageHeader, Table, Td, Th } from "@/components/ui";

export const metadata = { title: "Mentores" };

export default async function MentorsAdminPage() {
  const ctx = await requirePermission("mentorships.manage_all");
  const rows = await listMentorsAdmin(ctx);
  return (
    <>
      <PageHeader title="Mentores" description="Aprove os perfis antes que apareçam para os alunos. Para alguém virar mentor, dê o cargo Mentor em Usuários." />
      {rows.length === 0 ? <EmptyState title="Nenhum perfil de mentor cadastrado" /> : (
        <Table>
          <thead><tr><Th>Mentor</Th><Th>Sessões</Th><Th>Avaliação</Th><Th>Grupos</Th><Th>Situação</Th><Th><span className="sr-only">Ações</span></Th></tr></thead>
          <tbody>
            {rows.map((m) => (
              <tr key={m.id}>
                <Td><Link href={`/mentorias/${m.id}`} className="font-medium hover:text-brand">{m.user.name}</Link><div className="text-xs text-muted">{m.headline}</div></Td>
                <Td>{m.sessionsDone ?? 0} realizadas<div className="text-xs text-muted">{m._count.bookings} no total</div></Td>
                <Td>{m.ratingCount ? `★ ${m.ratingAvg!.toFixed(1)} (${m.ratingCount})` : "—"}</Td>
                <Td>{m._count.groups}</Td>
                <Td><Badge tone={m.status === "ACTIVE" ? "green" : m.status === "PENDING" ? "amber" : "gray"}>{MENTOR_STATUS[m.status]}</Badge></Td>
                <Td>
                  <form action={mentorStatusAction}>
                    <input type="hidden" name="id" value={m.id} /><input type="hidden" name="status" value={m.status === "ACTIVE" ? "INACTIVE" : "ACTIVE"} />
                    <button className="min-h-9 rounded-lg border border-line px-3 text-sm hover:bg-surface-2">{m.status === "ACTIVE" ? "Desativar" : "Aprovar"}</button>
                  </form>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </>
  );
}
