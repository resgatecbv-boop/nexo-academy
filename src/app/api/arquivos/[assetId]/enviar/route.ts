import { after } from "next/server";
import { apiAuth } from "@/lib/auth/api";
import { jsonError, sameOrigin } from "@/lib/http";
import { processAsset, receiveUpload } from "@/server/media";

export const maxDuration = 300;

/** Recebe o arquivo em fluxo (sem carregar tudo na memória). */
export async function PUT(req: Request, { params }: { params: Promise<{ assetId: string }> }) {
  if (!sameOrigin(req)) return Response.json({ error: "Origem inválida." }, { status: 403 });
  try {
    const ctx = await apiAuth();
    const { assetId } = await params;
    if (!req.body) return Response.json({ error: "Arquivo vazio." }, { status: 400 });
    const r = await receiveUpload(ctx, assetId, req.body);
    if (r.needsProcessing) after(() => processAsset(assetId));
    return Response.json({ ok: true, processing: r.needsProcessing });
  } catch (e) {
    return jsonError(e);
  }
}
