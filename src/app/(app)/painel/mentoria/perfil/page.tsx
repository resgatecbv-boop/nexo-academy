import { requirePermission } from "@/lib/auth/current";
import { companyTz, getMyMentorProfile } from "@/server/mentorship/mentors";
import { tzFormat } from "@/server/mentorship/view";
import { minutesToHHMM } from "@/lib/tz";
import { removeBlockAction } from "@/app/actions/mentorship";
import { Alert, Card, PageHeader } from "@/components/ui";
import { AvailabilityEditor, BlockForm, ProfileForm } from "@/components/mentorship-forms";
import { MentorTabs } from "../tabs";

export const metadata = { title: "Perfil de mentor" };

export default async function MentorProfilePage() {
  const ctx = await requirePermission("mentorships.manage_own");
  const p = await getMyMentorProfile(ctx);
  const tz = await companyTz(ctx.companyId!);
  const t = tzFormat(tz);
  return (
    <>
      <PageHeader title="Perfil e horários" description="Como os alunos veem você e quando podem agendar." />
      <MentorTabs active="/painel/mentoria/perfil" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="space-y-3">
          <h2 className="text-lg font-semibold">Perfil</h2>
          <ProfileForm p={p} />
        </Card>
        <div className="space-y-4">
          <Card className="space-y-3">
            <h2 className="text-lg font-semibold">Disponibilidade semanal</h2>
            {p ? (
              <>
                <p className="text-sm text-muted">Janelas recorrentes no fuso {tz.replace("_", " ")}. Os horários livres são calculados com a duração e o intervalo do perfil, descontando sessões, encontros de grupo e bloqueios.</p>
                <AvailabilityEditor initial={p.availability.map((a) => ({ weekday: a.weekday, start: minutesToHHMM(a.startMinute), end: minutesToHHMM(a.endMinute) }))} />
              </>
            ) : <Alert>Salve o perfil primeiro.</Alert>}
          </Card>
          {p && (
            <Card className="space-y-3">
              <h2 className="text-lg font-semibold">Bloqueios (férias, compromissos)</h2>
              <BlockForm />
              {p.blocks.length > 0 && (
                <ul className="divide-y divide-line text-sm">
                  {p.blocks.map((b) => (
                    <li key={b.id} className="flex items-center justify-between gap-2 py-2">
                      <span>{t.dt(b.startsAt)} até {t.dt(b.endsAt)}{b.reason && <span className="text-muted"> · {b.reason}</span>}</span>
                      <form action={removeBlockAction}><input type="hidden" name="id" value={b.id} /><button className="text-xs text-muted hover:text-red-600">Remover</button></form>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
