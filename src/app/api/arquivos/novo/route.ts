import { apiAuth } from "@/lib/auth/api";
import { jsonError, sameOrigin } from "@/lib/http";
import { rateLimit } from "@/lib/ratelimit";
import { createUpload } from "@/server/media";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return Response.json({ error: "Origem inválida." }, { status: 403 });
  try {
    const ctx = await apiAuth();
    await rateLimit(`upload:${ctx.userId}`, 60, 3600_000);
    return Response.json(await createUpload(ctx, await req.json()));
  } catch (e) {
    return jsonError(e);
  }
}
