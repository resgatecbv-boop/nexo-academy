import { createHmac } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { decrypt, encrypt } from "@/lib/crypto";
import { AppError } from "@/lib/errors";
import { parseEmbedUrl } from "@/lib/embed";
import { assertCan, type AuthContext } from "@/lib/rbac/context";

/**
 * Vídeo protegido com o DRM do Panda Vídeo: cada aluno recebe o player com uma marca d'água
 * com o próprio nome e e-mail, assinada pelo servidor (JWT HS256 com a chave secreta do grupo de DRM).
 * A chave fica cifrada no banco e nunca vai para o navegador; só o token assinado, que expira.
 * Ref.: help.pandavideo.com, "How to integrate Panda Video's DRM via API".
 */

export const WATERMARK_TTL_SECONDS = 6 * 3600;

const b64url = (v: string | Buffer) => Buffer.from(v).toString("base64url");

/** JWT HS256 mínimo (o mesmo formato do exemplo oficial com jsonwebtoken). */
export function signJwt(payload: Record<string, unknown>, secret: string) {
  const head = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64url(JSON.stringify(payload));
  const sig = createHmac("sha256", secret).update(`${head}.${body}`).digest("base64url");
  return `${head}.${body}.${sig}`;
}

export type Viewer = { name: string; email: string };

/** Texto da marca d'água: o que identifica quem vazou o vídeo, sem dados além de nome e e-mail. */
export function watermarkToken(groupId: string, secret: string, viewer: Viewer, now = Date.now()) {
  const iat = Math.floor(now / 1000);
  return signJwt({
    drm_group_id: groupId,
    string1: "Licenciado para",
    string2: viewer.name.slice(0, 80),
    string3: viewer.email.slice(0, 120),
    iat,
    exp: iat + WATERMARK_TTL_SECONDS,
  }, secret);
}

/** Proteção ligada, mas a chave não pode ser lida (ex.: APP_ENCRYPTION_KEY trocada): o vídeo fica bloqueado. */
export class VideoProtectionError extends AppError {
  constructor() { super("INVALID", "A proteção de vídeo está ligada, mas a chave do Panda Vídeo não pode ser lida. Peça ao administrador para salvá-la de novo em Configurações."); }
}

async function drmConfig(companyId: string) {
  const c = await db.company.findUnique({ where: { id: companyId }, select: { videoDrmGroupId: true, videoDrmSecret: true } });
  if (!c?.videoDrmGroupId || !c.videoDrmSecret) return null;
  try { return { groupId: c.videoDrmGroupId, secret: decrypt(c.videoDrmSecret) }; } catch { return "broken" as const; }
}

/**
 * URL do player para quem vai assistir. Vídeos do Panda ganham a marca d'água com o DRM da empresa,
 * quando configurado; YouTube e Vimeo seguem como estão (não têm essa proteção).
 */
export async function embedForViewer(companyId: string, rawUrl: string, viewer: Viewer, cache?: Map<string, Awaited<ReturnType<typeof drmConfig>>>) {
  const e = parseEmbedUrl(rawUrl);
  if (!e) return null;
  if (e.provider !== "panda") return e.embed;
  let cfg = cache?.get(companyId);
  if (cfg === undefined) { cfg = await drmConfig(companyId); cache?.set(companyId, cfg); }
  if (cfg === "broken") throw new VideoProtectionError();
  if (!cfg) return e.embed;
  return `${e.embed}&watermark=${watermarkToken(cfg.groupId, cfg.secret, viewer)}`;
}

export async function getVideoSettings(ctx: AuthContext) {
  assertCan(ctx, "company.settings");
  const c = await db.company.findUniqueOrThrow({ where: { id: ctx.companyId! }, select: { videoDrmGroupId: true, videoDrmSecret: true } });
  return { groupId: c.videoDrmGroupId ?? "", hasSecret: !!c.videoDrmSecret, broken: (await drmConfig(ctx.companyId!)) === "broken" };
}

const settingsSchema = z.object({
  groupId: z.string().trim().max(100).regex(/^[A-Za-z0-9-]*$/, "Use o ID do grupo de DRM como aparece no Panda Vídeo."),
  secret: z.string().trim().max(500).optional().default(""),
  remove: z.string().optional(),
});

export async function saveVideoSettings(ctx: AuthContext, input: unknown) {
  assertCan(ctx, "company.settings");
  const companyId = ctx.companyId!;
  const d = settingsSchema.parse(input);
  if (d.remove === "1") {
    await db.company.update({ where: { id: companyId }, data: { videoDrmGroupId: null, videoDrmSecret: null } });
  } else {
    const current = await db.company.findUniqueOrThrow({ where: { id: companyId }, select: { videoDrmSecret: true } });
    if (!d.groupId) throw new z.ZodError([{ code: "custom", path: ["groupId"], message: "Informe o ID do grupo de DRM." }]);
    if (!d.secret && !current.videoDrmSecret) throw new z.ZodError([{ code: "custom", path: ["secret"], message: "Informe a chave secreta do grupo de DRM." }]);
    await db.company.update({
      where: { id: companyId },
      // Chave em branco mantém a atual (ela nunca é mostrada de volta).
      data: { videoDrmGroupId: d.groupId, ...(d.secret ? { videoDrmSecret: encrypt(d.secret) } : {}) },
    });
  }
  await audit({ action: "company.video_drm_updated", companyId, actorUserId: ctx.userId, entityType: "company", entityId: companyId, metadata: { enabled: d.remove !== "1", groupId: d.remove === "1" ? null : d.groupId }, ip: ctx.ip, userAgent: ctx.userAgent });
}
