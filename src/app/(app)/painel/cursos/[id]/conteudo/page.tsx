import { requireAuth } from "@/lib/auth/current";
import { loadManagedCourse } from "@/server/course-access";
import { getCourseOutline } from "@/server/content";
import { Alert } from "@/components/ui";
import { OutlineEditor } from "./outline";

export const metadata = { title: "Módulos e aulas" };

export default async function ContentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ novo?: string; ia?: string }> }) {
  const ctx = await requireAuth();
  const { id } = await params;
  const sp = await searchParams;
  await loadManagedCourse(ctx, id);
  const outline = await getCourseOutline(id);
  return (
    <>
      {sp.ia && <div className="mb-4"><Alert tone="success">Curso criado em rascunho a partir da proposta da IA. Revise cada aula, confirme as informações técnicas e só então publique.</Alert></div>}
      {sp.novo && <div className="mb-4"><Alert tone="success">Curso criado como rascunho. Agora monte os módulos e as aulas.</Alert></div>}
      <OutlineEditor courseId={id} initial={outline.map((m) => ({
        id: m.id, title: m.title,
        lessons: m.lessons.map((l) => ({
          id: l.id, title: l.title, items: l.items.length, durationMinutes: l.durationMinutes, releaseType: l.releaseType,
          pending: l.items.some((i) => i.asset && i.asset.status !== "READY"),
        })),
      }))} />
    </>
  );
}
