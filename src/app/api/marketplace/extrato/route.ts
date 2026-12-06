import { getAuth } from "@/lib/auth/current";
import { statementCsv } from "@/server/marketplace/payouts";

/** Extrato do próprio parceiro em CSV (abre no Excel). */
export async function GET() {
  const ctx = await getAuth();
  if (!ctx) return new Response("Não autenticado.", { status: 401 });
  try {
    const csv = await statementCsv(ctx);
    return new Response(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="extrato-${new Date().toISOString().slice(0, 10)}.csv"`, "cache-control": "no-store" } });
  } catch {
    return new Response("Sem permissão.", { status: 403 });
  }
}
