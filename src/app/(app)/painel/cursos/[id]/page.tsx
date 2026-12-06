import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/rbac/context";
import { getCourseForEdit, LEVELS, listCategories, listTeachers, MODALITIES } from "@/server/courses";
import { Alert, Card } from "@/components/ui";
import { updateCourseAction } from "@/app/actions/courses";
import { CourseForm } from "../course-form";

export const metadata = { title: "Curso" };

export default async function CoursePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ duplicado?: string }> }) {
  const ctx = await requireAuth();
  const { id } = await params;
  const sp = await searchParams;
  const c = await getCourseForEdit(ctx, id);
  const all = can(ctx, "courses.manage_all");
  const [categories, teachers] = await Promise.all([listCategories(ctx.companyId!), listTeachers(ctx)]);
  const tlist = [...teachers];
  for (const extra of [c.owner, ...c.instructors.map((i) => i.user)]) if (!tlist.some((t) => t.id === extra.id)) tlist.push(extra);
  return (
    <>
      {sp.duplicado && <div className="mb-4"><Alert tone="success">Cópia criada como rascunho. Revise o nome e o código.</Alert></div>}
      <Card className="max-w-4xl">
        <CourseForm action={updateCourseAction} categories={categories} teachers={tlist} modalities={MODALITIES} levels={LEVELS} canChooseOwner={all} submitLabel="Salvar curso"
          values={{ ...c, instructorIds: c.instructors.map((i) => i.userId) }} />
      </Card>
    </>
  );
}
