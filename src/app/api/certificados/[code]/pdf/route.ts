import { certificatePdf } from "@/server/certificates";
import { rateLimit } from "@/lib/ratelimit";
import { clientIp } from "@/lib/ip";

/** PDF do certificado pelo código público (o mesmo do QR Code). Revogados/vencidos saem com marca-d'água. */
export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const ip = clientIp(req.headers) ?? "local";
  try { await rateLimit(`certpdf:${ip}`, 60, 600_000); } catch { return new Response("Muitas solicitações. Tente em alguns minutos.", { status: 429 }); }
  const r = await certificatePdf(code);
  if (!r) return new Response("Certificado não encontrado.", { status: 404 });
  const name = `certificado-${r.code}.pdf`;
  return new Response(new Uint8Array(r.bytes), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${name}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}
