import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { forbidden, invalid, notFound } from "@/lib/errors";
import { can, type AuthContext } from "@/lib/rbac/context";
import { sniffImage, storage } from "@/lib/storage";
import { loadManagedCourse } from "@/server/course-access";

/**
 * Fotos das páginas de venda: capa e banner do curso, foto e capa do mentor, capa de pacote e de grupo.
 * PNG, JPEG ou WebP até 3 MB, tipo verificado pelo conteúdo (SVG recusado).
 * São públicas (aparecem na vitrine), mas só saem pela chave registrada no banco.
 */
export const IMAGE_KINDS = ["curso", "curso-banner", "mentor-foto", "mentor-capa", "pacote", "grupo"] as const;
export type ImageKind = (typeof IMAGE_KINDS)[number];
export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

export function isImageKind(v: string): v is ImageKind {
  return (IMAGE_KINDS as readonly string[]).includes(v);
}

/** URL pública da imagem, com versão para o cache do navegador; null quando não há foto. */
export function imageUrl(kind: ImageKind, id: string, key: string | null | undefined, version: number) {
  return key ? `/api/imagens/${kind}/${id}?v=${version}` : null;
}

type Target = { companyId: string; key: string | null; version: number; save: (key: string | null, version: number) => Promise<unknown> };

/** Carrega o item e confere se quem envia pode alterá-lo. */
async function target(ctx: AuthContext, kind: ImageKind, id: string): Promise<Target> {
  if (!ctx.companyId) throw forbidden("Selecione uma empresa.");
  if (kind === "curso") {
    const c = await loadManagedCourse(ctx, id);
    return { companyId: c.companyId, key: c.coverKey, version: c.coverVersion, save: (coverKey, coverVersion) => db.course.update({ where: { id }, data: { coverKey, coverVersion } }) };
  }
  if (kind === "curso-banner") {
    const c = await loadManagedCourse(ctx, id);
    return { companyId: c.companyId, key: c.bannerKey, version: c.bannerVersion, save: (bannerKey, bannerVersion) => db.course.update({ where: { id }, data: { bannerKey, bannerVersion } }) };
  }
  if (kind === "mentor-foto" || kind === "mentor-capa") {
    const m = await db.mentorProfile.findUnique({ where: { id } });
    if (!m || m.companyId !== ctx.companyId) throw notFound("Mentor não encontrado.");
    if (m.userId !== ctx.userId && !can(ctx, "mentorships.manage_all")) throw forbidden("Só o próprio mentor ou a administração alteram as fotos.");
    const field = kind === "mentor-foto" ? "photoKey" : "coverKey";
    return { companyId: m.companyId, key: m[field], version: m.imageVersion, save: (key, imageVersion) => db.mentorProfile.update({ where: { id }, data: { [field]: key, imageVersion } }) };
  }
  if (kind === "pacote") {
    const p = await db.mentorshipPackage.findUnique({ where: { id }, include: { mentor: true } });
    if (!p || p.companyId !== ctx.companyId) throw notFound("Pacote não encontrado.");
    if (p.mentor.userId !== ctx.userId && !can(ctx, "mentorships.manage_all")) throw forbidden("Só o mentor do pacote pode alterá-lo.");
    return { companyId: p.companyId, key: p.coverKey, version: p.coverVersion, save: (coverKey, coverVersion) => db.mentorshipPackage.update({ where: { id }, data: { coverKey, coverVersion } }) };
  }
  const g = await db.mentorshipGroup.findUnique({ where: { id }, include: { mentor: true } });
  if (!g || g.companyId !== ctx.companyId) throw notFound("Grupo não encontrado.");
  if (g.mentor.userId !== ctx.userId && !can(ctx, "mentorships.manage_all")) throw forbidden("Só o mentor do grupo pode alterá-lo.");
  return { companyId: g.companyId, key: g.coverKey, version: g.coverVersion, save: (coverKey, coverVersion) => db.mentorshipGroup.update({ where: { id }, data: { coverKey, coverVersion } }) };
}

/** Apaga o arquivo só se nenhum registro ainda usa a chave (cursos copiados antes de cada cópia ter a própria capa). */
export async function removeImageFile(key: string) {
  const [c, m, p, g] = await Promise.all([
    db.course.count({ where: { OR: [{ coverKey: key }, { bannerKey: key }] } }),
    db.mentorProfile.count({ where: { OR: [{ photoKey: key }, { coverKey: key }] } }),
    db.mentorshipPackage.count({ where: { coverKey: key } }),
    db.mentorshipGroup.count({ where: { coverKey: key } }),
  ]);
  if (c + m + p + g === 0) await storage.remove(key);
}

export async function uploadImage(ctx: AuthContext, kind: ImageKind, id: string, file: File | null) {
  if (!file || file.size === 0) throw invalid("Escolha uma foto.");
  if (file.size > MAX_IMAGE_BYTES) throw invalid("A foto deve ter no máximo 3 MB.");
  const buf = Buffer.from(await file.arrayBuffer());
  const type = sniffImage(buf);
  if (!type) throw invalid("Formato não aceito. Envie PNG, JPEG ou WebP.");
  const t = await target(ctx, kind, id);
  const version = t.version + 1;
  const key = `companies/${t.companyId}/imagens/${kind}-${id}-${version}.${type.ext}`;
  await storage.put(key, buf);
  await t.save(key, version);
  await audit({ action: "sales_image.updated", companyId: t.companyId, actorUserId: ctx.userId, entityType: kind, entityId: id, metadata: { bytes: buf.length }, ip: ctx.ip, userAgent: ctx.userAgent });
  if (t.key) await removeImageFile(t.key);
}

export async function removeImage(ctx: AuthContext, kind: ImageKind, id: string) {
  const t = await target(ctx, kind, id);
  if (!t.key) return;
  await t.save(null, t.version + 1);
  await removeImageFile(t.key);
  await audit({ action: "sales_image.removed", companyId: t.companyId, actorUserId: ctx.userId, entityType: kind, entityId: id, ip: ctx.ip, userAgent: ctx.userAgent });
}

/** Chave registrada da imagem (para a rota pública). */
export async function imageKey(kind: ImageKind, id: string): Promise<string | null> {
  switch (kind) {
    case "curso": return (await db.course.findUnique({ where: { id }, select: { coverKey: true } }))?.coverKey ?? null;
    case "curso-banner": return (await db.course.findUnique({ where: { id }, select: { bannerKey: true } }))?.bannerKey ?? null;
    case "mentor-foto": return (await db.mentorProfile.findUnique({ where: { id }, select: { photoKey: true } }))?.photoKey ?? null;
    case "mentor-capa": return (await db.mentorProfile.findUnique({ where: { id }, select: { coverKey: true } }))?.coverKey ?? null;
    case "pacote": return (await db.mentorshipPackage.findUnique({ where: { id }, select: { coverKey: true } }))?.coverKey ?? null;
    case "grupo": return (await db.mentorshipGroup.findUnique({ where: { id }, select: { coverKey: true } }))?.coverKey ?? null;
  }
}
