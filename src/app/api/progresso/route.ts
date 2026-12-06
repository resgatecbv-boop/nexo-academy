import { apiAuth } from "@/lib/auth/api";
import { jsonError, sameOrigin } from "@/lib/http";
import { rateLimit } from "@/lib/ratelimit";
import { confirmItem, recordProgress } from "@/server/learning";

/** Batimentos do player e confirmações de conteúdo. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return Response.json({ error: "Origem inválida." }, { status: 403 });
  try {
    const ctx = await apiAuth();
    await rateLimit(`progress:${ctx.userId}`, 400, 3600_000);
    const body = await req.json();
    if (body?.action === "confirm") return Response.json(await confirmItem(ctx, String(body.itemId ?? "")));
    return Response.json(await recordProgress(ctx, body));
  } catch (e) {
    return jsonError(e);
  }
}
