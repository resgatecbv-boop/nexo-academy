import { requirePermission } from "@/lib/auth/current";
import { companyTz, getMyMentorProfile } from "@/server/mentorship/mentors";
import { mentorStudents } from "@/server/mentorship/bookings";
import { tzFormat } from "@/server/mentorship/view";
import { toggleGoalAction } from "@/app/actions/mentorship";
import { Alert, Card, PageHeader } from "@/components/ui";
import { GoalForm } from "@/components/mentorship-forms";
import { MentorTabs } from "../tabs";

export const metadata = { title: "Mentorados" };

export default async function MenteesPage() {
  const ctx = await requirePermission("mentorships.manage_own");
  const p = await getMyMentorProfile(ctx);
  const students = p ? await mentorStudents(ctx) : [];
  const t = tzFormat(await companyTz(ctx.companyId!));
  return (
    <>
      <PageHeader title="Mentorados" description="Plano de desenvolvimento: metas que o aluno acompanha em Minhas mentorias." />
      <MentorTabs active="/painel/mentoria/mentorados" />
      {!p ? <Alert>Crie seu perfil de mentor primeiro.</Alert> : students.length === 0 ? <Card><p className="text-sm text-muted">Os alunos que agendarem sessões com você aparecem aqui.</p></Card> : (
        <div className="grid gap-4 lg:grid-cols-2">
          {students.map((s) => (
            <Card key={s.id} className="space-y-3">
              <h2 className="text-lg font-semibold">{s.name}</h2>
              {s.goals.length === 0 ? <p className="text-sm text-muted">Sem metas.</p> : (
                <ul className="space-y-1">
                  {s.goals.map((g) => (
                    <li key={g.id}>
                      <form action={toggleGoalAction} className="flex items-start gap-2 text-sm">
                        <input type="hidden" name="id" value={g.id} />
                        <button className="mt-0.5 size-5 shrink-0 rounded border border-line text-xs leading-none" aria-label={g.done ? "Marcar como pendente" : "Marcar como concluída"}>{g.done ? "✓" : ""}</button>
                        <span className={g.done ? "text-muted line-through" : ""}>{g.title}{g.dueAt && <span className="text-muted"> · até {t.date(g.dueAt)}</span>}</span>
                      </form>
                    </li>
                  ))}
                </ul>
              )}
              {p.status === "ACTIVE" && <GoalForm studentId={s.id} />}
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
