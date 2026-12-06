import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/rbac/context";
import { listCourseStudents } from "@/server/learning";
import { formatDate, formatDateTime } from "@/lib/format";
import { Badge, Card, EmptyState, Table, Td, Th } from "@/components/ui";
import { EnrollForm, CancelEnrollment } from "./forms";

export const metadata = { title: "Alunos do curso" };

const STATUS = { ACTIVE: ["Ativa", "green"], COMPLETED: ["Concluída", "brand"], CANCELLED: ["Cancelada", "gray"], EXPIRED: ["Expirada", "amber"] } as const;

function hours(s: number) {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? `${h} h ${m} min` : `${m} min`;
}

export default async function CourseStudentsPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireAuth();
  const { id } = await params;
  const rows = await listCourseStudents(ctx, id);
  const manage = can(ctx, "enrollments.manage");
  const now = new Date();
  return (
    <div className="space-y-4">
      {manage && (
        <Card>
          <h2 className="mb-1 text-lg font-semibold">Matricular aluno</h2>
          <p className="mb-3 text-sm text-muted">Informe o e-mail de um usuário já cadastrado nesta empresa. A matrícula manual não gera cobrança.</p>
          <EnrollForm courseId={id} />
        </Card>
      )}
      {rows.length === 0 ? (
        <EmptyState title="Nenhum aluno matriculado">As matrículas aparecerão aqui com o progresso de cada aluno.</EmptyState>
      ) : (
        <Table>
          <thead><tr><Th>Aluno</Th><Th>Situação</Th><Th>Progresso</Th><Th>Tempo de estudo</Th><Th>Último acesso</Th><Th>Acesso até</Th>{manage && <Th><span className="sr-only">Ações</span></Th>}</tr></thead>
          <tbody>
            {rows.map((e) => {
              const expired = e.status === "ACTIVE" && e.expiresAt && e.expiresAt <= now;
              const [label, tone] = STATUS[expired ? "EXPIRED" : e.status];
              return (
                <tr key={e.id}>
                  <Td><div className="font-medium">{e.user.name}</div><div className="text-xs text-muted">{e.user.email}</div></Td>
                  <Td>
                    <Badge tone={tone}>{label}</Badge>
                    {e.flaggedEvents > 0 && <div className="mt-1 text-xs text-amber-700 dark:text-amber-400" title="Avanços no vídeo acima do tempo real decorrido. Esses trechos não foram contados como assistidos.">{e.flaggedEvents} avanço(s) não contabilizado(s)</div>}
                  </Td>
                  <Td>
                    <div className="flex items-center gap-2">
                      <div className="h-2 w-24 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={e.progressPercent} aria-valuemin={0} aria-valuemax={100}>
                        <div className="h-full bg-brand" style={{ width: `${e.progressPercent}%` }} />
                      </div>
                      <span className="text-sm">{e.progressPercent}%</span>
                    </div>
                  </Td>
                  <Td>{hours(e.secondsStudied)}</Td>
                  <Td>{e.lastAccessAt ? formatDateTime(e.lastAccessAt) : "Nunca acessou"}</Td>
                  <Td>{e.expiresAt ? formatDate(e.expiresAt) : "Sem prazo"}</Td>
                  {manage && <Td>{e.status === "ACTIVE" && <CancelEnrollment courseId={id} enrollmentId={e.id} />}</Td>}
                </tr>
              );
            })}
          </tbody>
        </Table>
      )}
    </div>
  );
}
