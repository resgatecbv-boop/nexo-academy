import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/rbac/context";
import { listCourseStudents } from "@/server/learning";
import { formatDate, formatDateTime } from "@/lib/format";
import { Badge, Card, EmptyState, Table, Td, Th } from "@/components/ui";
import { EnrollForm, CancelEnrollment, PracticalForm, AttendanceForm } from "./forms";
import { db } from "@/lib/db";
import { canRecordPractical } from "@/server/assessments";
import { attendanceRule } from "@/server/completion";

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
  const course = await db.course.findUniqueOrThrow({ where: { id }, include: { instructors: true } });
  const mayRecord = canRecordPractical(ctx, course);
  const practical = course.requiresPractical && mayRecord;
  const attendance = attendanceRule(course);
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
          <thead><tr><Th>Aluno</Th><Th>Situação</Th><Th>Progresso</Th><Th>Provas</Th>{attendance.required && <Th>Frequência</Th>}{course.requiresPractical && <Th>Prática</Th>}<Th>Tempo de estudo</Th><Th>Último acesso</Th><Th>Acesso até</Th>{manage && <Th><span className="sr-only">Ações</span></Th>}</tr></thead>
          <tbody>
            {rows.map((e) => {
              const expired = e.status === "ACTIVE" && e.expiresAt && e.expiresAt <= now;
              const [label, tone] = STATUS[expired ? "EXPIRED" : e.status];
              return (
                <tr key={e.id}>
                  <Td><div className="font-medium">{e.user.name}</div><div className="text-xs text-muted">{e.user.email}</div>{(e.edition > 1 || e.archiveKey) && <div className="text-xs text-muted">{e.edition}ª edição{e.archiveKey ? " (histórico)" : ""}</div>}</Td>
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
                  <Td>
                    {(() => {
                      const finals = e.attempts.filter((a) => a.exam.kind === "FINAL");
                      if (!finals.length) return <span className="text-muted">—</span>;
                      const best = Math.max(...finals.map((a) => a.score ?? 0));
                      return <span>{best}% {finals.some((a) => a.passed) ? <Badge tone="green">aprovado</Badge> : <Badge tone="amber">{finals.length} tentativa(s)</Badge>}</span>;
                    })()}
                    {e.certificate && <div className="mt-1 text-xs"><a href={`/validar/${e.certificate.code}`} className="text-brand hover:underline">Certificado {e.certificate.code}</a>{e.certificate.status === "REVOKED" && " (revogado)"}</div>}
                  </Td>
                  {attendance.required && (
                    <Td>
                      {e.attendances[0] ? <div className="text-sm"><Badge tone={e.attendances[0].percent >= attendance.min ? "green" : "red"}>{e.attendances[0].percent}%</Badge> <span className="text-xs text-muted">mínimo {attendance.min}%</span><div className="text-xs text-muted">{e.attendances[0].recordedBy.name} · {formatDate(e.attendances[0].recordedAt)}</div></div> : <span className="text-muted">Pendente</span>}
                      {mayRecord && !e.archiveKey && e.status !== "CANCELLED" && <AttendanceForm courseId={id} enrollmentId={e.id} />}
                    </Td>
                  )}
                  {course.requiresPractical && (
                    <Td>
                      {e.practicals[0] ? <div className="text-sm"><Badge tone={e.practicals[0].result === "PASSED" ? "green" : "red"}>{e.practicals[0].result === "PASSED" ? "Apto" : "Não apto"}</Badge><div className="text-xs text-muted">{e.practicals[0].evaluator.name} · {formatDate(e.practicals[0].assessedAt)}</div></div> : <span className="text-muted">Pendente</span>}
                      {practical && !e.archiveKey && e.status !== "CANCELLED" && <PracticalForm courseId={id} enrollmentId={e.id} />}
                    </Td>
                  )}
                  <Td>{hours(e.secondsStudied)}</Td>
                  <Td>{e.lastAccessAt ? formatDateTime(e.lastAccessAt) : "Nunca acessou"}</Td>
                  <Td>{e.expiresAt ? formatDate(e.expiresAt) : "Sem prazo"}</Td>
                  {manage && <Td>{e.status === "ACTIVE" && !e.archiveKey && <CancelEnrollment courseId={id} enrollmentId={e.id} />}</Td>}
                </tr>
              );
            })}
          </tbody>
        </Table>
      )}
    </div>
  );
}
