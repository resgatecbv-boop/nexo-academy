import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Verificação de saúde para o balanceador/monitor: banco acessível. Não expõe configuração. */
export async function GET() {
  const started = Date.now();
  try {
    await db.$queryRaw`SELECT 1`;
    return Response.json({ status: "ok", db: "ok", ms: Date.now() - started }, { headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json({ status: "erro", db: "indisponível" }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
