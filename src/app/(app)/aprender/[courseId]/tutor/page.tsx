import Link from "next/link";
import { requireAuth } from "@/lib/auth/current";
import { AppError } from "@/lib/errors";
import { aiStatus } from "@/lib/ai";
import { getStudentCourse } from "@/server/learning";
import { getConversation, tutorConversations, TUTOR_ACTIONS } from "@/server/ai/tutor";
import { getAiSettings } from "@/server/ai/governance";
import { AiChat, type ChatMessage } from "@/components/ai-chat";
import { deleteConversationAction } from "@/app/actions/ai";
import { Alert, ButtonLink, Card, EmptyState } from "@/components/ui";
import { ConfirmButton } from "@/components/form";

export const metadata = { title: "Tutor de IA" };
export const dynamic = "force-dynamic";

export default async function TutorPage({ params, searchParams }: { params: Promise<{ courseId: string }>; searchParams: Promise<{ c?: string; aula?: string }> }) {
  const ctx = await requireAuth();
  const { courseId } = await params;
  const sp = await searchParams;
  let view: Awaited<ReturnType<typeof getStudentCourse>>;
  try {
    view = await getStudentCourse(ctx, courseId);
  } catch (e) {
    if (e instanceof AppError) return <EmptyState title="Tutor indisponível">{e.message}</EmptyState>;
    throw e;
  }
  const status = aiStatus();
  const settings = await getAiSettings(view.course.companyId);
  const conversations = await tutorConversations(ctx, courseId);
  let current: ChatMessage[] = [];
  let conversationId: string | undefined;
  if (sp.c) {
    try {
      const c = await getConversation(ctx, sp.c);
      if (c.courseId === courseId) {
        conversationId = c.id;
        current = c.messages.map((m) => ({ id: m.id, role: m.role as "user" | "assistant", content: m.content, sources: m.sources }));
      }
    } catch { /* conversa de outro usuário ou removida */ }
  }
  const lessons = view.modules.flatMap((m) => m.lessons.map((l) => ({ ...l, label: `${m.position}.${l.position} ${l.title}` })));
  const lesson = sp.aula ? lessons.find((l) => l.id === sp.aula && l.availability.available) : undefined;
  const quick = Object.entries(TUTOR_ACTIONS)
    .filter(([k]) => lesson || k !== "resumo")
    .map(([key, label]) => ({ key, label }));

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <nav className="flex flex-wrap items-center gap-1 text-sm text-muted" aria-label="Trilha">
        <Link href="/aprender" className="hover:text-brand">Meus cursos</Link><span>/</span>
        <Link href={`/aprender/${courseId}`} className="hover:text-brand">{view.course.title}</Link>
      </nav>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">NEXO Intelligence · Tutor de IA</h1>
          <p className="text-sm text-muted">{lesson ? <>Sobre a aula <strong>{lesson.label}</strong> · <Link className="text-brand hover:underline" href={`/aprender/${courseId}/tutor`}>perguntar sobre o curso todo</Link></> : "Pergunte sobre qualquer aula liberada deste curso."}</p>
        </div>
        <ButtonLink variant="secondary" href={`/aprender/${courseId}/tutor${lesson ? `?aula=${lesson.id}` : ""}`}>Nova conversa</ButtonLink>
      </header>

      {!status.available ? (
        <Alert tone="error">A inteligência artificial ainda não foi configurada nesta instalação.</Alert>
      ) : !settings.enabled || !settings.tutorEnabled ? (
        <Alert tone="error">O tutor de IA está desativado pela administração.</Alert>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_16rem]">
          <Card>
            {status.testMode && <div className="mb-3"><Alert>Modo de teste: nenhuma IA é chamada. O sistema mostra os trechos do material encontrados para a pergunta.</Alert></div>}
            <AiChat key={conversationId ?? "nova"} kind="tutor" courseId={courseId} lessonId={lesson?.id} conversationId={conversationId} initial={current} quickActions={quick} />
          </Card>
          <aside className="space-y-3">
            <Card className="p-4">
              <h2 className="mb-2 text-sm font-semibold">Conversas anteriores</h2>
              {conversations.length === 0 ? <p className="text-xs text-muted">Nenhuma ainda.</p> : (
                <ul className="space-y-1 text-sm">
                  {conversations.map((c) => (
                    <li key={c.id}>
                      <Link href={`/aprender/${courseId}/tutor?c=${c.id}`} aria-current={c.id === conversationId ? "page" : undefined}
                        className="block truncate rounded px-2 py-1 hover:bg-surface-2 aria-[current=page]:font-semibold aria-[current=page]:text-brand">{c.title}</Link>
                    </li>
                  ))}
                </ul>
              )}
              {conversationId && (
                <form action={deleteConversationAction} className="mt-3">
                  <input type="hidden" name="conversationId" value={conversationId} />
                  <input type="hidden" name="back" value={`/aprender/${courseId}/tutor`} />
                  <ConfirmButton variant="secondary" message="Excluir esta conversa?">Excluir conversa</ConfirmButton>
                </form>
              )}
            </Card>
            <p className="px-1 text-xs text-muted">Durante uma prova em andamento o tutor fica indisponível. Suas conversas ficam visíveis só para você.</p>
          </aside>
        </div>
      )}
    </div>
  );
}
