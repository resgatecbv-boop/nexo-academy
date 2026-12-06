import { Readable } from "node:stream";
import { db } from "@/lib/db";
import { verifySignedUrl } from "@/lib/signed-url";
import { storage } from "@/lib/storage";

/**
 * Entrega de arquivos privados por link assinado e temporário.
 * Variantes: original (com suporte a Range para vídeo/áudio), download, pdf, page-N, thumb-N.
 */
export async function GET(req: Request, { params }: { params: Promise<{ assetId: string; variant: string }> }) {
  const { assetId, variant } = await params;
  const url = new URL(req.url);
  if (!verifySignedUrl(assetId, variant, url.searchParams)) return new Response("Link expirado ou inválido.", { status: 403 });
  const asset = await db.mediaAsset.findUnique({ where: { id: assetId } });
  if (!asset || asset.status === "UPLOADING" || asset.status === "FAILED") return new Response("Não encontrado", { status: 404 });

  let key = asset.storageKey, type = asset.mime, disposition: string | null = null;
  const m = variant.match(/^(page|thumb)-(\d{1,4})$/);
  if (m) {
    const page = await db.mediaPage.findUnique({ where: { assetId_index: { assetId, index: Number(m[2]) } } });
    if (!page) return new Response("Não encontrado", { status: 404 });
    key = m[1] === "page" ? page.imageKey : page.thumbKey;
    type = "image/png";
  } else if (variant === "pdf") {
    key = asset.pdfKey ?? (asset.kind === "PDF" ? asset.storageKey : "");
    type = "application/pdf";
    if (!key) return new Response("Não encontrado", { status: 404 });
  } else if (variant === "download") {
    disposition = `attachment; filename*=UTF-8''${encodeURIComponent(asset.originalName)}`;
  } else if (variant !== "original") {
    return new Response("Não encontrado", { status: 404 });
  }

  const size = await storage.size(key);
  if (size === null) return new Response("Não encontrado", { status: 404 });
  const headers: Record<string, string> = {
    "Content-Type": type,
    "Cache-Control": "private, max-age=3600",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
    "Accept-Ranges": "bytes",
    "Content-Disposition": disposition ?? "inline",
  };
  const range = req.headers.get("range")?.match(/^bytes=(\d*)-(\d*)$/);
  if (range && (range[1] || range[2])) {
    let start = range[1] ? Number(range[1]) : size - Number(range[2]);
    let end = range[1] && range[2] ? Number(range[2]) : size - 1;
    start = Math.max(0, start); end = Math.min(end, size - 1, start + 8 * 1024 * 1024 - 1);
    if (start > end || start >= size) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    return new Response(Readable.toWeb(storage.stream(key, { start, end })) as ReadableStream, {
      status: 206, headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) },
    });
  }
  return new Response(Readable.toWeb(storage.stream(key)) as ReadableStream, { headers: { ...headers, "Content-Length": String(size) } });
}
