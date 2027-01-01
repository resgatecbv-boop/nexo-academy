import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { invalid } from "@/lib/errors";
import { sniffImage, storage } from "@/lib/storage";
import { MAX_IMAGE_BYTES } from "@/server/sales-images";

/**
 * Coloca capas (3:4) e banners (16:9) prontos nos cursos já cadastrados, pelo endereço (slug) do curso:
 * <pasta>/capas/<slug>.jpg e <pasta>/banners/<slug>.jpg. Só troca imagem: textos, preço e publicação não mudam.
 * As imagens antigas não são apagadas, para dar para desfazer.
 */
const KINDS = [
  { dir: "capas", kind: "curso", key: "coverKey", version: "coverVersion" },
  { dir: "banners", kind: "curso-banner", key: "bannerKey", version: "bannerVersion" },
] as const;
type Field = (typeof KINDS)[number]["key"];
/** Por curso e imagem: a chave que havia antes e a que entrou no lugar. */
type Backup = Record<string, Partial<Record<Field, { before: string | null; after: string }>>>;
const backupKey = (companyId: string) => `companies/${companyId}/capas-anteriores.json`;
const readBackup = async (companyId: string): Promise<Backup | null> => {
  const raw = await storage.get(backupKey(companyId));
  return raw && JSON.parse(raw.toString());
};

async function readImages(dir: string) {
  const files = new Map<string, Buffer>();
  for (const k of KINDS) {
    const folder = path.join(dir, k.dir);
    if (!existsSync(folder)) continue;
    for (const f of (await readdir(folder)).filter((n) => /\.(jpe?g|png|webp)$/i.test(n))) {
      const buf = await readFile(path.join(folder, f));
      if (!sniffImage(buf)) throw invalid(`${k.dir}/${f} não é uma imagem.`);
      if (buf.length > MAX_IMAGE_BYTES) throw invalid(`${k.dir}/${f} passa de 3 MB.`);
      files.set(`${k.dir}/${path.parse(f).name}`, buf);
    }
  }
  if (!files.size) throw invalid(`Nenhuma imagem em ${dir}. Esperava as pastas "capas" e "banners".`);
  return files;
}

/** Compara as imagens da pasta com as atuais; com `apply`, grava. Devolve o que mudou e o que não casou. */
export async function applyCovers(companyId: string, dir: string, apply: boolean) {
  const files = await readImages(dir);
  const courses = await db.course.findMany({ where: { companyId }, select: { id: true, slug: true, title: true, coverKey: true, coverVersion: true, bannerKey: true, bannerVersion: true }, orderBy: { title: "asc" } });
  const slugs = new Set(courses.map((c) => c.slug));
  const unknown = [...new Set([...files.keys()].map((f) => f.split("/")[1]))].filter((s) => !slugs.has(s));
  const without = courses.filter((c) => !KINDS.some((k) => files.has(`${k.dir}/${c.slug}`))).map((c) => c.title);
  const changed: string[] = [];
  const backup = (await readBackup(companyId)) ?? {};

  for (const c of courses) {
    const data: Partial<Record<Field, string>> & { coverVersion?: number; bannerVersion?: number } = {};
    for (const k of KINDS) {
      const buf = files.get(`${k.dir}/${c.slug}`);
      const current = c[k.key];
      if (!buf || (current && (await storage.get(current))?.equals(buf))) continue;
      const version = c[k.version] + 1;
      const key = `companies/${companyId}/imagens/${k.kind}-${c.id}-${version}.${sniffImage(buf)!.ext}`;
      data[k.key] = key;
      data[k.version] = version;
      if (!apply) continue;
      // Rodar de novo com outras imagens não troca o "antes" da primeira vez, a menos que alguém tenha mudado a foto no painel.
      const old = backup[c.id]?.[k.key];
      backup[c.id] = { ...backup[c.id], [k.key]: { before: old && old.after === current ? old.before : current, after: key } };
      await storage.put(key, buf);
    }
    if (!Object.keys(data).length) continue;
    changed.push(c.title);
    if (!apply) continue;
    // A cópia vai antes do banco: se parar no meio, o que já mudou pode ser desfeito.
    await storage.put(backupKey(companyId), Buffer.from(JSON.stringify(backup, null, 2)));
    await db.course.update({ where: { id: c.id }, data });
  }
  if (apply && changed.length) await audit({ action: "sales_image.updated", companyId, entityType: "course", metadata: { origem: "capas:aplicar", cursos: changed.length } });
  return { changed, unknown, without };
}

/** Volta às imagens anteriores. Foto trocada no painel depois da aplicação fica como está. Devolve quantos cursos voltaram. */
export async function undoCovers(companyId: string) {
  const backup = await readBackup(companyId);
  if (!backup) return 0;
  const courses = await db.course.findMany({ where: { companyId, id: { in: Object.keys(backup) } }, select: { id: true, coverKey: true, bannerKey: true } });
  let n = 0;
  for (const c of courses) {
    const mine = KINDS.filter((k) => backup[c.id][k.key]?.after === c[k.key]);
    if (!mine.length) continue;
    await db.course.update({ where: { id: c.id }, data: Object.fromEntries(mine.flatMap((k) => [[k.key, backup[c.id][k.key]!.before], [k.version, { increment: 1 }]])) });
    n++;
  }
  await audit({ action: "sales_image.updated", companyId, entityType: "course", metadata: { origem: "capas:aplicar --desfazer", cursos: n } });
  await storage.remove(backupKey(companyId));
  return n;
}
