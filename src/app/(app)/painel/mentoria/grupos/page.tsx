import Link from "next/link";
import { requirePermission } from "@/lib/auth/current";
import { getMyMentorProfile } from "@/server/mentorship/mentors";
import { GROUP_STATUS, mentorGroups } from "@/server/mentorship/groups";
import { formatCurrency } from "@/lib/format";
import { Alert, Badge, Card, PageHeader, Table, Td, Th } from "@/components/ui";
import { GroupForm } from "@/components/mentorship-forms";
import { MentorTabs } from "../tabs";

export const metadata = { title: "Grupos de mentoria" };

export default async function MentorGroupsPage() {
  const ctx = await requirePermission("mentorships.manage_own");
  const p = await getMyMentorProfile(ctx);
  const groups = p ? await mentorGroups(ctx) : [];
  return (
    <>
      <PageHeader title="Grupos" description="Mentorias coletivas com encontros ao vivo, mural, presença e gravações." />
      <MentorTabs active="/painel/mentoria/grupos" />
      {!p ? <Alert>Crie seu perfil de mentor primeiro.</Alert> : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div>
            {groups.length === 0 ? <Card><p className="text-sm text-muted">Nenhum grupo criado.</p></Card> : (
              <Table>
                <thead><tr><Th>Grupo</Th><Th>Participantes</Th><Th>Encontros</Th><Th>Preço</Th><Th>Situação</Th></tr></thead>
                <tbody>
                  {groups.map((g) => (
                    <tr key={g.id}>
                      <Td><Link href={`/mentorias/grupos/${g.id}`} className="font-medium hover:text-brand">{g.title}</Link></Td>
                      <Td>{g._count.members} / {g.capacity}</Td>
                      <Td>{g._count.sessions}</Td>
                      <Td>{g.priceCents === 0 ? "Gratuito" : formatCurrency(g.priceCents)}</Td>
                      <Td><Badge tone={g.status === "OPEN" ? "green" : g.status === "DRAFT" ? "amber" : "gray"}>{GROUP_STATUS[g.status]}</Badge></Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </div>
          <Card className="space-y-3">
            <h2 className="text-lg font-semibold">Novo grupo</h2>
            {p.status === "ACTIVE" ? <GroupForm /> : <Alert>Disponível depois que a administração aprovar seu perfil.</Alert>}
          </Card>
        </div>
      )}
    </>
  );
}
