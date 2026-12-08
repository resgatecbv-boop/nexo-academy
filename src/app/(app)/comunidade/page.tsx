import Link from "next/link";
import { requirePermission } from "@/lib/auth/current";
import { AppError } from "@/lib/errors";
import { getFeed, listSpaces } from "@/server/community";
import { companyTz } from "@/server/mentorship/mentors";
import { tzFormat } from "@/server/mentorship/view";
import { communityDeleteAction, communityLikeAction, communityModerateAction, communityToggleAction } from "@/app/actions/community";
import { Alert, Badge, Card, EmptyState, PageHeader, cx } from "@/components/ui";
import { CommunityPostForm } from "@/components/community-forms";

export const metadata = { title: "Comunidade" };

const KIND = { POST: null, QUESTION: ["Pergunta", "amber"], ANNOUNCEMENT: ["Comunicado", "brand"] } as const;

function Act({ action, fields, children, className }: { action: (fd: FormData) => Promise<void>; fields: Record<string, string>; children: React.ReactNode; className?: string }) {
  return (
    <form action={action} className="inline">
      {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <button className={cx("text-xs text-muted hover:text-brand", className)}>{children}</button>
    </form>
  );
}

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("");
}

function Avatar({ name }: { name: string }) {
  return <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-soft text-sm font-bold text-brand-strong dark:text-brand-accent">{initials(name)}</span>;
}

function LikeButton({ postId, liked, count }: { postId: string; liked: boolean; count: number }) {
  return (
    <form action={communityLikeAction} className="inline">
      <input type="hidden" name="postId" value={postId} />
      <button aria-pressed={liked} aria-label={liked ? "Descurtir" : "Curtir"}
        className={cx("inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold", liked ? "border-brand bg-brand/10 text-brand" : "border-line text-muted hover:border-brand hover:text-brand")}>
        <span aria-hidden>{liked ? "♥" : "♡"}</span>{count > 0 ? count : "Curtir"}
      </button>
    </form>
  );
}

export default async function ComunidadePage({ searchParams }: { searchParams: Promise<{ espaco?: string; pagina?: string; publicacao?: string }> }) {
  const ctx = await requirePermission("learning.self");
  const sp = await searchParams;
  const courseId = sp.espaco || null;
  const spaces = await listSpaces(ctx);
  let feed: Awaited<ReturnType<typeof getFeed>>;
  try {
    feed = await getFeed(ctx, courseId, Number(sp.pagina) || 1, { postId: sp.publicacao || undefined });
  } catch (e) {
    if (!(e instanceof AppError)) throw e;
    return (
      <>
        <PageHeader title="Comunidade" />
        <Alert tone="error">{e.message}</Alert>
        {courseId && <p className="mt-4"><Link href="/comunidade" className="font-semibold text-brand hover:underline">Ir para o espaço Geral</Link></p>}
      </>
    );
  }
  const t = tzFormat(await companyTz(ctx.companyId!));
  const href = (c: string | null, page?: number) => {
    const q = new URLSearchParams();
    if (c) q.set("espaco", c);
    if (page && page > 1) q.set("pagina", String(page));
    const s = q.toString();
    return s ? `/comunidade?${s}` : "/comunidade";
  };

  return (
    <>
      <PageHeader
        title="Comunidade"
        description={courseId ? `Espaço exclusivo dos alunos de ${feed.title}.` : "Troque experiências, tire dúvidas e acompanhe os comunicados da escola."}
        actions={feed.moderator && !courseId ? (
          <Act action={communityToggleAction} fields={{ enabled: String(!feed.enabled) }} className="rounded-lg border border-line px-3 py-2 text-sm font-semibold">
            {feed.enabled ? "Desligar comunidade" : "Ligar comunidade"}
          </Act>
        ) : null}
      />

      <nav aria-label="Espaços da comunidade" className="mb-4 flex gap-2 overflow-x-auto pb-1">
        {spaces.map((s) => {
          const active = s.courseId === courseId;
          return (
            <Link key={s.courseId ?? "geral"} href={href(s.courseId)} aria-current={active ? "page" : undefined}
              className={cx("whitespace-nowrap rounded-full border px-3 py-1.5 text-sm", active ? "border-brand bg-brand font-semibold text-brand-fg" : "border-line hover:border-brand")}>
              {s.courseId ? s.title : "🏠 Geral"}
            </Link>
          );
        })}
      </nav>

      {!feed.enabled && <div className="mb-4"><Alert>A comunidade está desligada: só a equipe consegue vê-la. Clique em “Ligar comunidade” para abrir aos alunos.</Alert></div>}

      <div className="mx-auto max-w-3xl space-y-4">
        {sp.publicacao ? (
          <Link href={href(courseId)} className="inline-block text-sm font-semibold text-brand hover:underline">← Voltar ao mural</Link>
        ) : feed.enabled && <Card><CommunityPostForm courseId={courseId} moderator={feed.moderator} /></Card>}

        {feed.posts.length === 0 ? (
          <EmptyState title={sp.publicacao ? "Publicação não encontrada" : "Nenhuma publicação ainda"}>Seja a primeira pessoa a puxar assunto neste espaço.</EmptyState>
        ) : feed.posts.map((p) => {
          const k = KIND[p.kind];
          return (
            <Card key={p.id} className={cx("space-y-3", p.hiddenAt && "opacity-60", p.pinned && "border-brand")}>
              <div className="flex items-start gap-3">
                <Avatar name={p.author.name} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-semibold">{p.author.name}</span>
                    {k && <Badge tone={k[1]}>{k[0]}</Badge>}
                    {p.pinned && <Badge tone="brand">📌 Fixado</Badge>}
                    {p.hiddenAt && <Badge tone="red">Oculto</Badge>}
                    <span className="text-xs text-muted">{t.dt(p.createdAt)}</span>
                  </div>
                  <p className="mt-1 whitespace-pre-line break-words text-sm leading-relaxed">{p.body}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 border-t border-line pt-2">
                <LikeButton postId={p.id} liked={p.likedByMe} count={p.likeCount} />
                <span className="text-xs text-muted">{p.replyCount} comentário{p.replyCount === 1 ? "" : "s"}</span>
                <span className="ml-auto flex flex-wrap gap-3">
                  {feed.moderator && <Act action={communityModerateAction} fields={{ postId: p.id, action: p.pinned ? "unpin" : "pin" }}>{p.pinned ? "Desafixar" : "Fixar"}</Act>}
                  {feed.moderator && <Act action={communityModerateAction} fields={{ postId: p.id, action: p.hiddenAt ? "unhide" : "hide" }}>{p.hiddenAt ? "Reexibir" : "Ocultar"}</Act>}
                  {p.canDelete && <Act action={communityDeleteAction} fields={{ postId: p.id }} className="hover:text-red-600">Excluir</Act>}
                </span>
              </div>

              {p.replies.length > 0 && (
                <ul className="space-y-3 border-l-2 border-line pl-3">
                  {p.replies.map((r) => (
                    <li key={r.id} className={cx("text-sm", r.hiddenAt && "opacity-60")}>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">{r.author.name}</span>
                        <span className="text-xs text-muted">{t.dt(r.createdAt)}</span>
                        {r.hiddenAt && <Badge tone="red">Oculto</Badge>}
                      </div>
                      <p className="whitespace-pre-line break-words">{r.body}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-3">
                        <LikeButton postId={r.id} liked={r.likedByMe} count={r.likeCount} />
                        {feed.moderator && <Act action={communityModerateAction} fields={{ postId: r.id, action: r.hiddenAt ? "unhide" : "hide" }}>{r.hiddenAt ? "Reexibir" : "Ocultar"}</Act>}
                        {r.canDelete && <Act action={communityDeleteAction} fields={{ postId: r.id }} className="hover:text-red-600">Excluir</Act>}
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              {p.replyCount > p.replies.length && (
                <Link href={`${href(courseId)}${courseId ? "&" : "?"}publicacao=${p.id}`} className="block text-sm font-semibold text-brand hover:underline">
                  Ver os {p.replyCount} comentários
                </Link>
              )}

              {feed.enabled && !p.hiddenAt && (
                <details className="text-sm">
                  <summary className="cursor-pointer text-muted">Comentar</summary>
                  <div className="mt-2"><CommunityPostForm parentId={p.id} /></div>
                </details>
              )}
            </Card>
          );
        })}

        {feed.pages > 1 && (
          <nav aria-label="Páginas" className="flex items-center justify-between text-sm">
            {feed.page > 1 ? <Link href={href(courseId, feed.page - 1)} className="font-semibold text-brand hover:underline">← Mais recentes</Link> : <span />}
            <span className="text-muted">Página {feed.page} de {feed.pages}</span>
            {feed.page < feed.pages ? <Link href={href(courseId, feed.page + 1)} className="font-semibold text-brand hover:underline">Mais antigas →</Link> : <span />}
          </nav>
        )}
      </div>
    </>
  );
}
