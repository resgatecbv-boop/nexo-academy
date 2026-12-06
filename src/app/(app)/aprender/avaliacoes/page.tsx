import Link from "next/link";
import { requireAuth } from "@/lib/auth/current";
import { myAssessments } from "@/server/assessments";
import { formatDateTime } from "@/lib/format";
import { Badge, Card, EmptyState, PageHeader, Table, Td, Th } from "@/components/ui";

export const metadata = { title: "Minhas avaliações" };

export default async function MyAssessmentsPage() {
  const ctx = await requireAuth();
  const { attempts, practicals } = await myAssessments(ctx);
  return (
    <>
      <PageHeader title="Minhas avaliações" />
      {attempts.length === 0 && practicals.length === 0 ? <EmptyState title="Nenhuma avaliação feita ainda">As provas ficam na página de cada curso.</EmptyState> : (
        <div className="space-y-6">
          {attempts.length > 0 && (
            <Table>
              <thead><tr><Th>Prova</Th><Th>Curso</Th><Th>Nota</Th><Th>Resultado</Th><Th>Data</Th></tr></thead>
              <tbody>
                {attempts.map((a) => (
                  <tr key={a.id}>
                    <Td><Link href={`/aprender/prova/${a.id}`} className="font-medium text-brand hover:underline">{a.exam.title}</Link><div className="text-xs text-muted">Tentativa {a.number}{a.exam.kind === "QUIZ" ? " · exercício" : ""}</div></Td>
                    <Td>{a.exam.course.title}</Td>
                    <Td>{a.score}%</Td>
                    <Td>{a.passed ? <Badge tone="green">Aprovado</Badge> : <Badge tone="red">Abaixo do mínimo</Badge>}</Td>
                    <Td>{formatDateTime(a.submittedAt)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          {practicals.length > 0 && (
            <Card>
              <h2 className="mb-2 font-semibold">Avaliações práticas</h2>
              <ul className="divide-y divide-line text-sm">
                {practicals.map((p) => <li key={p.id} className="py-2">{p.enrollment.course.title} · <Badge tone={p.result === "PASSED" ? "green" : "red"}>{p.result === "PASSED" ? "Apto" : "Não apto"}</Badge>{p.score !== null ? ` · ${p.score}%` : ""} · {p.evaluator.name} · {formatDateTime(p.assessedAt)}{p.notes && <p className="text-muted">{p.notes}</p>}</li>)}
              </ul>
            </Card>
          )}
        </div>
      )}
    </>
  );
}
