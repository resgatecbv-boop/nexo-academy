import Link from "next/link";
import { requireAuth } from "@/lib/auth/current";
import { getLessonForEdit } from "@/server/content";
import { signedFileUrl } from "@/lib/signed-url";
import { parseEmbedUrl } from "@/lib/embed";
import { Card } from "@/components/ui";
import { LessonSettings, ItemList, AddContent } from "./editor";

export const metadata = { title: "Editar aula" };

export default async function LessonEditPage({ params }: { params: Promise<{ id: string; lessonId: string }> }) {
  const ctx = await requireAuth();
  const { id, lessonId } = await params;
  const { lesson, siblings } = await getLessonForEdit(ctx, lessonId);
  const items = lesson.items.map((i) => ({
    id: i.id, type: i.type, title: i.title, body: i.body, url: i.url, allowDownload: i.allowDownload, required: i.required, minWatchPercent: i.minWatchPercent,
    embed: i.type === "EMBED" && i.url ? parseEmbedUrl(i.url)?.embed ?? null : null,
    asset: i.asset && {
      id: i.asset.id, name: i.asset.originalName, status: i.asset.status, error: i.asset.error, notes: i.asset.conversionNotes,
      pages: i.asset.pageCount, duration: i.asset.durationSeconds, size: Number(i.asset.sizeBytes),
      src: i.asset.status === "READY" ? signedFileUrl(i.asset.id, "original", ctx.userId, 3 * 3600) : null,
      thumb: i.asset.status === "READY" && i.asset.pageCount ? signedFileUrl(i.asset.id, "thumb-1", ctx.userId, 3 * 3600) : null,
    },
  }));
  return (
    <div className="space-y-4">
      <Link href={`/painel/cursos/${id}/conteudo`} className="text-sm text-brand hover:underline">← Voltar para módulos e aulas</Link>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_380px]">
        <div className="space-y-4">
          <Card>
            <h2 className="mb-1 text-lg font-semibold">Conteúdos da aula</h2>
            <p className="mb-4 text-sm text-muted">Uma aula pode reunir vários conteúdos. A aula só conta como concluída quando o aluno conclui todos os obrigatórios: abrir a aula não basta.</p>
            <ItemList courseId={id} lessonId={lessonId} items={items} />
          </Card>
          <Card><AddContent courseId={id} lessonId={lessonId} /></Card>
        </div>
        <Card className="h-fit">
          <h2 className="mb-4 text-lg font-semibold">Configurações</h2>
          <LessonSettings courseId={id} lesson={{ id: lesson.id, title: lesson.title, summary: lesson.summary, durationMinutes: lesson.durationMinutes, isPreview: lesson.isPreview, releaseType: lesson.releaseType, releaseAt: lesson.releaseAt, releaseDays: lesson.releaseDays, prerequisiteLessonId: lesson.prerequisiteLessonId, module: lesson.module.title }}
            siblings={siblings.map((s) => ({ id: s.id, title: `${s.module.position}.${s.position} ${s.title}` }))} />
        </Card>
      </div>
    </div>
  );
}
