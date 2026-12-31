import Link from "next/link";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/rbac/context";
import { redirect } from "next/navigation";
import { COURSE_STATUS, listCourses, MODALITIES } from "@/server/courses";
import { coursePrice, priceLabel } from "@/lib/price";
import { formatDate } from "@/lib/format";
import { Badge, ButtonLink, Card, EmptyState, Input, PageHeader, Select, Table, Td, Th } from "@/components/ui";

export const metadata = { title: "Cursos" };

const tone = { DRAFT: "amber", PUBLISHED: "green", ARCHIVED: "gray" } as const;

export default async function CoursesPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string }> }) {
  const ctx = await requireAuth();
  if (!can(ctx, "courses.manage_all") && !can(ctx, "courses.manage_own") && !can(ctx, "courses.read")) redirect("/sem-permissao");
  const sp = await searchParams;
  const rows = await listCourses(ctx, { q: sp.q?.slice(0, 100), status: sp.status });
  const canCreate = can(ctx, "courses.manage_all") || can(ctx, "courses.manage_own");
  return (
    <>
      <PageHeader title="Cursos" description={can(ctx, "courses.manage_all") || can(ctx, "courses.read") ? "Todos os cursos da empresa." : "Cursos sob sua responsabilidade."}
        actions={canCreate && <ButtonLink href="/painel/cursos/novo">Novo curso</ButtonLink>} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">{[{label:"Cursos encontrados",value:rows.length},{label:"Publicados",value:rows.filter(c=>c.status==="PUBLISHED").length},{label:"Rascunhos",value:rows.filter(c=>c.status==="DRAFT").length},{label:"Matrículas nos resultados",value:rows.reduce((n,c)=>n+c._count.enrollments,0)}].map(k=><Card key={k.label} className="border-t-2 border-t-brand"><p className="text-xs text-muted">{k.label}</p><p className="mt-2 text-3xl font-bold">{k.value}</p></Card>)}</div>
      <form className="mb-4 grid gap-2 sm:grid-cols-[1fr_200px_auto]" role="search">
        <Input name="q" placeholder="Buscar por nome ou código" defaultValue={sp.q} aria-label="Buscar" />
        <Select name="status" defaultValue={sp.status ?? ""} aria-label="Situação">
          <option value="">Todas as situações</option>
          {Object.entries(COURSE_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
        <button className="min-h-11 rounded-lg border border-line px-4 text-sm font-medium hover:bg-surface-2">Filtrar</button>
      </form>
      {rows.length === 0 ? (
        <EmptyState title="Nenhum curso encontrado">{canCreate && "Crie o primeiro curso para começar a montar módulos e aulas."}</EmptyState>
      ) : (
        <Table>
          <thead><tr><Th>Curso</Th><Th>Modalidade</Th><Th>Responsável</Th><Th>Aulas</Th><Th>Alunos</Th><Th>Preço</Th><Th>Situação</Th></tr></thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id} className="hover:bg-surface-2/60">
                <Td>
                  {c.canManage ? <Link href={`/painel/cursos/${c.id}`} className="font-medium hover:text-brand">{c.title}</Link> : <span className="font-medium">{c.title}</span>}
                  <div className="text-xs text-muted">{c.code}{c.category ? ` · ${c.category.name}` : ""} · atualizado {formatDate(c.updatedAt)}</div>
                </Td>
                <Td>{MODALITIES[c.modality]}</Td>
                <Td>{c.owner.name}</Td>
                <Td>{c._count.lessons}</Td>
                <Td>{c._count.enrollments}</Td>
                <Td>{priceLabel(coursePrice(c))}</Td>
                <Td><Badge tone={tone[c.status]}>{COURSE_STATUS[c.status]}</Badge>{c.reviewRequestedAt && <span className="ml-1"><Badge tone="brand">Aguardando aprovação</Badge></span>}{c.isTemplate && <span className="ml-1"><Badge>Modelo</Badge></span>}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </>
  );
}
