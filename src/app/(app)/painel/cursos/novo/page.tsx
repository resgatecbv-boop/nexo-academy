import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/current";
import { can } from "@/lib/rbac/context";
import { LEVELS, listCategories, listTeachers, MODALITIES } from "@/server/courses";
import { Card, PageHeader } from "@/components/ui";
import { createCourseAction } from "@/app/actions/courses";
import { CourseForm } from "../course-form";
import { companyTz } from "@/server/mentorship/mentors";

export const metadata = { title: "Novo curso" };

export default async function NewCoursePage() {
  const ctx = await requireAuth();
  if (!can(ctx, "courses.manage_all") && !can(ctx, "courses.manage_own")) redirect("/sem-permissao");
  const [categories, teachers, tz] = await Promise.all([listCategories(ctx.companyId!), listTeachers(ctx), companyTz(ctx.companyId!)]);
  const all = can(ctx, "courses.manage_all");
  const tlist = all ? teachers : [{ id: ctx.userId, name: ctx.name }];
  if (all && !tlist.some((t) => t.id === ctx.userId)) tlist.unshift({ id: ctx.userId, name: ctx.name });
  return (
    <>
      <PageHeader title="Novo curso" description="O curso começa como rascunho. Depois você monta módulos e aulas e publica quando estiver pronto." />
      <Card className="max-w-4xl">
        <CourseForm action={createCourseAction} categories={categories} teachers={tlist} modalities={MODALITIES} levels={LEVELS} tz={tz} canChooseOwner={all} submitLabel="Criar curso"
          values={{ ownerId: ctx.userId }} />
      </Card>
    </>
  );
}
