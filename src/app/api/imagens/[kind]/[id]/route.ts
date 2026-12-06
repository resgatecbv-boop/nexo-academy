import { sniffImage, storage } from "@/lib/storage";
import { imageKey, isImageKind } from "@/server/sales-images";

/** Fotos das páginas de venda. Públicas, mas só servidas pela chave registrada no banco. */
export async function GET(_: Request, { params }: { params: Promise<{ kind: string; id: string }> }) {
  const { kind, id } = await params;
  if (!isImageKind(kind) || !/^[a-z0-9]{10,40}$/i.test(id)) return new Response("Não encontrado", { status: 404 });
  const key = await imageKey(kind, id);
  const data = key ? await storage.get(key) : null;
  const type = data && sniffImage(data);
  if (!data || !type) return new Response("Não encontrado", { status: 404 });
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": type.mime,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
    },
  });
}
