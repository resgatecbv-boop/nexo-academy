import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readFile, rm, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

/**
 * Armazenamento privado de arquivos em disco local, fora da pasta pública.
 * Os arquivos só saem por rotas que checam acesso ou por links assinados e
 * temporários (src/lib/signed-url.ts). Para produção em várias instâncias,
 * trocar por um driver S3 compatível com a mesma interface.
 */
const root = () => path.resolve(/*turbopackIgnore: true*/ process.env.STORAGE_DIR ?? "./storage");

export function storagePath(key: string) {
  if (!/^[a-zA-Z0-9/_.-]+$/.test(key) || key.includes("..")) throw new Error("Chave de arquivo inválida.");
  const full = path.resolve(/*turbopackIgnore: true*/ root(), key);
  if (!full.startsWith(root() + path.sep)) throw new Error("Chave de arquivo inválida.");
  return full;
}

export class TooLargeError extends Error {}

export const storage = {
  async put(key: string, data: Buffer) {
    const p = storagePath(key);
    await mkdir(/*turbopackIgnore: true*/ path.dirname(p), { recursive: true });
    await writeFile(/*turbopackIgnore: true*/ p, data);
  },
  /** Grava um fluxo com limite de tamanho; devolve os bytes gravados. */
  async putStream(key: string, body: ReadableStream<Uint8Array> | Readable, maxBytes: number): Promise<number> {
    const p = storagePath(key);
    await mkdir(/*turbopackIgnore: true*/ path.dirname(p), { recursive: true });
    let total = 0;
    const limiter = new Transform({
      transform(chunk: Buffer, _enc, cb) {
        total += chunk.length;
        if (total > maxBytes) cb(new TooLargeError("Arquivo maior que o permitido."));
        else cb(null, chunk);
      },
    });
    const src = body instanceof Readable ? body : Readable.fromWeb(body as import("node:stream/web").ReadableStream<Uint8Array>);
    try {
      await pipeline(src, limiter, createWriteStream(/*turbopackIgnore: true*/ p));
    } catch (e) {
      await rm(/*turbopackIgnore: true*/ p, { force: true });
      throw e;
    }
    return total;
  },
  async get(key: string): Promise<Buffer | null> {
    try { return await readFile(/*turbopackIgnore: true*/ storagePath(key)); } catch { return null; }
  },
  async size(key: string): Promise<number | null> {
    try { return (await stat(/*turbopackIgnore: true*/ storagePath(key))).size; } catch { return null; }
  },
  stream(key: string, range?: { start: number; end: number }) {
    return createReadStream(/*turbopackIgnore: true*/ storagePath(key), range);
  },
  async head(key: string, bytes = 16): Promise<Buffer> {
    const chunks: Buffer[] = [];
    for await (const c of createReadStream(/*turbopackIgnore: true*/ storagePath(key), { start: 0, end: bytes - 1 })) chunks.push(c as Buffer);
    return Buffer.concat(chunks);
  },
  async remove(key: string) {
    try { await unlink(/*turbopackIgnore: true*/ storagePath(key)); } catch { /* já removido */ }
  },
  async removeDir(prefix: string) {
    await rm(/*turbopackIgnore: true*/ storagePath(prefix), { recursive: true, force: true });
  },
};

export const localStorage = storage;

/** Detecta o tipo real do arquivo pelos primeiros bytes (não confia na extensão). */
export function sniffImage(buf: Buffer): { mime: string; ext: string } | null {
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: "image/png", ext: "png" };
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (buf.length > 12 && buf.subarray(0, 4).toString() === "RIFF" && buf.subarray(8, 12).toString() === "WEBP") return { mime: "image/webp", ext: "webp" };
  return null;
}

/** Tipos aceitos nas aulas, verificados pelo conteúdo. */
export function sniffFile(buf: Buffer): { mime: string; family: "pdf" | "zip" | "ole" | "mp4" | "webm" | "mp3" | "ogg" | "wav" | "image" } | null {
  const img = sniffImage(buf);
  if (img) return { mime: img.mime, family: "image" };
  const s = buf.subarray(0, 12).toString("latin1");
  if (s.startsWith("%PDF-")) return { mime: "application/pdf", family: "pdf" };
  if (buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04) return { mime: "application/zip", family: "zip" }; // pptx/docx/xlsx
  if (buf.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))) return { mime: "application/x-ole-storage", family: "ole" }; // ppt/doc/xls
  if (s.slice(4, 8) === "ftyp") return { mime: "video/mp4", family: "mp4" };
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return { mime: "video/webm", family: "webm" };
  if (s.startsWith("ID3") || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)) return { mime: "audio/mpeg", family: "mp3" };
  if (s.startsWith("OggS")) return { mime: "audio/ogg", family: "ogg" };
  if (s.startsWith("RIFF") && buf.subarray(8, 12).toString() === "WAVE") return { mime: "audio/wav", family: "wav" };
  return null;
}
