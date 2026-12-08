import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/rbac/context";
import { getCourseForEdit, LEVELS, listCategories, listTeachers, MODALITIES } from "@/server/courses";
import { Alert, Card } from "@/components/ui";
import { updateCourseAction } from "@/app/actions/courses";
import { CourseForm } from "../course-form";
import { companyTz } from "@/server/mentorship/mentors";
import { ImageUpload } from "@/components/image-upload";
import { imageUrl } from "@/server/sales-images";

export const metadata = { title: "Curso" };

export default async function CoursePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ duplicado?: string }> }) {
  const ctx = await requireAuth();
  const { id } = await params;
  const sp = await searchParams;
  const c = await getCourseForEdit(ctx, id);
  const all = can(ctx, "courses.manage_all");
  const [categories, teachers, tz] = await Promise.all([listCategories(ctx.companyId!), listTeachers(ctx), companyTz(ctx.companyId!)]);
  const tlist = [...teachers];
  for (const extra of [c.owner, ...c.instructors.map((i) => i.user)]) if (!tlist.some((t) => t.id === extra.id)) tlist.push(extra);
  return (
    <>
      {sp.duplicado && <div className="mb-4"><Alert tone="success">Cópia criada como rascunho. Revise o nome e o código.</Alert></div>}
      <Card className="mb-4 max-w-4xl space-y-2">
        <h2 className="text-lg font-semibold">Foto de capa</h2>
        <p className="text-sm text-muted">Aparece no topo da página de venda e no card da vitrine, com o título por cima.</p>
        <ImageUpload kind="curso" id={c.id} current={imageUrl("curso", c.id, c.coverKey, c.coverVersion)} label="Enviar foto de capa" />
      </Card>
      <Card className="max-w-4xl">
        <CourseForm action={updateCourseAction} categories={categories} teachers={tlist} modalities={MODALITIES} levels={LEVELS} tz={tz} canChooseOwner={all} submitLabel="Salvar curso"
          values={{ ...c, instructorIds: c.instructors.map((i) => i.userId) }} />
      </Card>
    </>
  );
}
