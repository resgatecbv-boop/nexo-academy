import { mkdir, readFile, writeFile, unlink } from "node:fs/promises";
import path from "node:path";

/**
 * Armazenamento privado de arquivos. Etapa 1: disco local fora da pasta
 * pública (arquivos só saem por rotas que checam acesso). A interface é a
 * mesma que o driver S3 compatível usará na Etapa 2 (com URLs temporárias).
 */
export interface Storage {
  put(key: string, data: Buffer): Promise<void>;
  get(key: string): Promise<Buffer | null>;
  remove(key: string): Promise<void>;
}

function safePath(root: string, key: string) {
  if (!/^[a-zA-Z0-9/_.-]+$/.test(key) || key.includes("..")) throw new Error("Chave de arquivo inválida.");
  const full = path.resolve(root, key);
  if (!full.startsWith(path.resolve(root) + path.sep)) throw new Error("Chave de arquivo inválida.");
  return full;
}

export const localStorage: Storage = {
  async put(key, data) {
    const p = safePath(process.env.STORAGE_DIR ?? "./storage", key);
    await mkdir(/*turbopackIgnore: true*/ path.dirname(p), { recursive: true });
    await writeFile(/*turbopackIgnore: true*/ p, data);
  },
  async get(key) {
    try { return await readFile(/*turbopackIgnore: true*/ safePath(process.env.STORAGE_DIR ?? "./storage", key)); } catch { return null; }
  },
  async remove(key) {
    try { await unlink(/*turbopackIgnore: true*/ safePath(process.env.STORAGE_DIR ?? "./storage", key)); } catch { /* já removido */ }
  },
};

export const storage: Storage = localStorage;

/** Detecta o tipo real do arquivo pelos primeiros bytes (não confia na extensão). */
export function sniffImage(buf: Buffer): { mime: string; ext: string } | null {
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: "image/png", ext: "png" };
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (buf.length > 12 && buf.subarray(0, 4).toString() === "RIFF" && buf.subarray(8, 12).toString() === "WEBP") return { mime: "image/webp", ext: "webp" };
  return null;
}
