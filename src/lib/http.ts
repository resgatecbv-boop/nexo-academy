import { AppError } from "@/lib/errors";

/** Rejeita requisições de outra origem (proteção CSRF para rotas JSON com cookie). */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return req.headers.get("sec-fetch-site") === "same-origin";
  try { return new URL(origin).host === req.headers.get("host"); } catch { return false; }
}

export function jsonError(e: unknown) {
  if (e instanceof AppError) {
    const status = { FORBIDDEN: 403, NOT_FOUND: 404, INVALID: 400, CONFLICT: 409, UNAUTHENTICATED: 401, RATE_LIMITED: 429 }[e.code];
    return Response.json({ error: e.message }, { status });
  }
  if (e && typeof e === "object" && "issues" in e) return Response.json({ error: "Dados inválidos." }, { status: 400 });
  console.error(e);
  return Response.json({ error: "Erro interno." }, { status: 500 });
}
