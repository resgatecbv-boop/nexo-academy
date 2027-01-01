import { CURRENT } from "@/server/enrollments";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { forbidden, invalid, notFound } from "@/lib/errors";
import { rateLimit } from "@/lib/ratelimit";
import { can, type AuthContext } from "@/lib/rbac/context";

/**
 * Comunidade dos alunos: mural com publicações, comentários e curtidas.
 * Espaço "Geral" (courseId nulo) para todos os alunos da escola e um espaço por curso,
 * visível só para quem está matriculado, para a equipe do curso e para quem modera.
 */

export const POSTS_PER_PAGE = 20;
/** Comentários mostrados por publicação no mural; a conversa inteira abre na própria publicação. */
export const REPLIES_PREVIEW = 20;

type Space = { courseId: string | null; title: string };

function company(ctx: AuthContext) {
  if (!ctx.companyId || !can(ctx, "learning.self")) throw forbidden();
  return ctx.companyId;
}

const isModerator = (ctx: AuthContext) => can(ctx, "community.moderate");

/** Equipe do curso (responsável, instrutores ou quem gerencia todos os cursos) modera o espaço do curso. */
async function isCourseStaff(ctx: AuthContext, courseId: string) {
  if (can(ctx, "courses.manage_all")) return true;
  const c = await db.course.findUnique({ where: { id: courseId }, select: { ownerId: true, instructors: { where: { userId: ctx.userId }, select: { userId: true } } } });
  return !!c && (c.ownerId === ctx.userId || c.instructors.length > 0);
}

/** Confere o acesso ao espaço e diz se a pessoa modera esse espaço. */
async function spaceAccess(ctx: AuthContext, courseId: string | null) {
  const companyId = company(ctx);
  const c = await db.company.findUnique({ where: { id: companyId }, select: { communityEnabled: true } });
  const moderator = isModerator(ctx);
  if (!c?.communityEnabled && !moderator) throw notFound("A comunidade está desligada.");
  if (!courseId) return { companyId, moderator, enabled: !!c?.communityEnabled };
  const course = await db.course.findUnique({ where: { id: courseId }, select: { companyId: true, title: true } });
  if (!course || course.companyId !== companyId) throw notFound("Espaço não encontrado.");
  if (moderator) return { companyId, moderator, enabled: !!c?.communityEnabled, courseTitle: course.title };
  const staff = await isCourseStaff(ctx, courseId);
  if (!staff) {
    const e = await db.enrollment.findFirst({ where: { userId: ctx.userId, courseId, ...CURRENT, status: { in: ["ACTIVE", "COMPLETED"] } }, select: { id: true } });
    if (!e) throw forbidden("Este espaço é só para os alunos do curso.");
  }
  return { companyId, moderator: staff, enabled: !!c?.communityEnabled, courseTitle: course.title };
}

/** Espaços que a pessoa pode abrir: Geral + cursos em que está matriculada ou que ajuda a conduzir. */
export async function listSpaces(ctx: AuthContext): Promise<Space[]> {
  const companyId = company(ctx);
  const where = isModerator(ctx) || can(ctx, "courses.manage_all")
    ? { companyId, status: { not: "ARCHIVED" as const } }
    : {
        companyId,
        OR: [
          { enrollments: { some: { userId: ctx.userId, ...CURRENT, status: { in: ["ACTIVE" as const, "COMPLETED" as const] } } } },
          { ownerId: ctx.userId },
          { instructors: { some: { userId: ctx.userId } } },
        ],
      };
  const courses = await db.course.findMany({ where, select: { id: true, title: true }, orderBy: { title: "asc" }, take: 100 });
  return [{ courseId: null, title: "Geral" }, ...courses.map((c) => ({ courseId: c.id, title: c.title }))];
}

export async function getFeed(ctx: AuthContext, courseId: string | null, page = 1, opts: { postId?: string } = {}) {
  const a = await spaceAccess(ctx, courseId);
  const take = POSTS_PER_PAGE;
  const skip = Math.max(0, (Math.floor(page) || 1) - 1) * take;
  const visible = a.moderator ? {} : { hiddenAt: null };
  const where = { companyId: a.companyId, courseId, parentId: null, ...visible, ...(opts.postId ? { id: opts.postId } : {}) };
  const [posts, total] = await Promise.all([
    db.communityPost.findMany({
      where, orderBy: [{ pinned: "desc" }, { createdAt: "desc" }], skip, take,
      include: {
        author: { select: { id: true, name: true } },
        _count: { select: { likes: true, replies: { where: visible } } },
        likes: { where: { userId: ctx.userId }, select: { userId: true } },
        replies: {
          // No mural, os comentários mais recentes; na publicação aberta, todos.
          where: visible, orderBy: { createdAt: opts.postId ? "asc" : "desc" }, ...(opts.postId ? {} : { take: REPLIES_PREVIEW }),
          include: { author: { select: { id: true, name: true } }, _count: { select: { likes: true } }, likes: { where: { userId: ctx.userId }, select: { userId: true } } },
        },
      },
    }),
    db.communityPost.count({ where }),
  ]);
  const shape = <T extends { _count: { likes: number }; likes: { userId: string }[]; authorId: string }>(p: T) => ({
    ...p, likeCount: p._count.likes, likedByMe: p.likes.length > 0, canDelete: p.authorId === ctx.userId || a.moderator,
  });
  return {
    enabled: a.enabled, moderator: a.moderator, title: a.courseTitle ?? "Geral",
    page: skip / take + 1, pages: Math.max(1, Math.ceil(total / take)),
    posts: posts.map((p) => ({ ...shape(p), replyCount: p._count.replies, replies: (opts.postId ? p.replies : [...p.replies].reverse()).map(shape) })),
  };
}

const postSchema = z.object({
  body: z.string().trim().min(2, "Escreva a mensagem.").max(5000, "Mensagem muito longa (máximo de 5.000 caracteres)."),
  kind: z.enum(["POST", "QUESTION", "ANNOUNCEMENT"]).default("POST"),
  courseId: z.string().optional().transform((v) => v || null),
  parentId: z.string().optional().transform((v) => v || null),
});

export async function createPost(ctx: AuthContext, input: unknown) {
  const d = postSchema.parse(input);
  let courseId = d.courseId;
  if (d.parentId) {
    const parent = await db.communityPost.findUnique({ where: { id: d.parentId } });
    if (!parent || parent.companyId !== ctx.companyId || parent.parentId || parent.hiddenAt) throw invalid("Publicação não encontrada para comentar.");
    courseId = parent.courseId;
  }
  const a = await spaceAccess(ctx, courseId);
  if (!a.enabled) throw invalid("A comunidade está desligada. Ligue-a para publicar.");
  if (d.kind === "ANNOUNCEMENT" && !a.moderator) throw forbidden("Só a equipe publica comunicados.");
  await rateLimit(`community:${ctx.userId}`, 15, 10 * 60_000);
  return db.communityPost.create({
    data: { companyId: a.companyId, courseId, authorId: ctx.userId, parentId: d.parentId, body: d.body, kind: d.parentId ? "POST" : d.kind, pinned: !d.parentId && d.kind === "ANNOUNCEMENT" },
  });
}

async function loadPost(ctx: AuthContext, postId: string) {
  const p = await db.communityPost.findUnique({ where: { id: postId } });
  if (!p || p.companyId !== ctx.companyId) throw notFound("Publicação não encontrada.");
  const a = await spaceAccess(ctx, p.courseId);
  if (p.hiddenAt && !a.moderator) throw notFound("Publicação não encontrada.");
  return { p, a };
}

/** Curte ou descurte. Devolve se ficou curtido. */
export async function toggleLike(ctx: AuthContext, postId: string) {
  const { p, a } = await loadPost(ctx, postId);
  if (!a.enabled) throw invalid("A comunidade está desligada.");
  const key = { postId_userId: { postId: p.id, userId: ctx.userId } };
  const existing = await db.communityLike.findUnique({ where: key });
  if (existing) { await db.communityLike.delete({ where: key }); return false; }
  await db.communityLike.upsert({ where: key, create: { postId: p.id, userId: ctx.userId }, update: {} });
  return true;
}

export async function deletePost(ctx: AuthContext, postId: string) {
  const { p, a } = await loadPost(ctx, postId);
  if (p.authorId !== ctx.userId && !a.moderator) throw forbidden("Você só exclui as próprias publicações.");
  await db.communityPost.delete({ where: { id: p.id } });
  if (p.authorId !== ctx.userId) {
    await audit({ action: "community.post_deleted", companyId: p.companyId, actorUserId: ctx.userId, entityType: "community_post", entityId: p.id, metadata: { authorId: p.authorId, courseId: p.courseId } });
  }
}

export async function moderatePost(ctx: AuthContext, postId: string, action: "pin" | "unpin" | "hide" | "unhide") {
  const { p, a } = await loadPost(ctx, postId);
  if (!a.moderator) throw forbidden("Só a equipe modera a comunidade.");
  if ((action === "pin" || action === "unpin") && p.parentId) throw invalid("Só publicações podem ser fixadas, não comentários.");
  const data =
    action === "pin" ? { pinned: true } :
    action === "unpin" ? { pinned: false } :
    action === "hide" ? { hiddenAt: new Date(), hiddenById: ctx.userId } :
    { hiddenAt: null, hiddenById: null };
  await db.communityPost.update({ where: { id: p.id }, data });
  if (action === "hide" || action === "unhide") {
    await audit({ action: `community.post_${action === "hide" ? "hidden" : "restored"}`, companyId: p.companyId, actorUserId: ctx.userId, entityType: "community_post", entityId: p.id, metadata: { authorId: p.authorId } });
  }
}

export async function setCommunityEnabled(ctx: AuthContext, enabled: boolean) {
  const companyId = company(ctx);
  if (!isModerator(ctx)) throw forbidden();
  await db.company.update({ where: { id: companyId }, data: { communityEnabled: enabled } });
  await audit({ action: enabled ? "community.enabled" : "community.disabled", companyId, actorUserId: ctx.userId, entityType: "company", entityId: companyId });
}
