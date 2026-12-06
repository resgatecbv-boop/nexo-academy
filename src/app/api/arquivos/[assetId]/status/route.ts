import { db } from "@/lib/db";
import { apiAuth } from "@/lib/auth/api";
import { jsonError } from "@/lib/http";

export async function GET(_: Request, { params }: { params: Promise<{ assetId: string }> }) {
  try {
    const ctx = await apiAuth();
    const { assetId } = await params;
    const a = await db.mediaAsset.findUnique({ where: { id: assetId }, select: { companyId: true, status: true, pageCount: true, durationSeconds: true, error: true, conversionNotes: true } });
    if (!a || a.companyId !== ctx.companyId) return Response.json({ error: "Não encontrado." }, { status: 404 });
    const { companyId: _c, ...rest } = a;
    void _c;
    return Response.json(rest, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return jsonError(e);
  }
}
