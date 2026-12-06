import { db } from "@/lib/db";
import { sniffImage, storage } from "@/lib/storage";

/** Logotipos são públicos (aparecem no site), mas só são servidos pela chave registrada. */
export async function GET(_: Request, { params }: { params: Promise<{ companyId: string }> }) {
  const { companyId } = await params;
  const b = await db.branding.findUnique({ where: { companyId }, select: { logoKey: true } });
  if (!b?.logoKey) return new Response("Não encontrado", { status: 404 });
  const data = await storage.get(b.logoKey);
  const kind = data && sniffImage(data);
  if (!data || !kind) return new Response("Não encontrado", { status: 404 });
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": kind.mime,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
    },
  });
}
