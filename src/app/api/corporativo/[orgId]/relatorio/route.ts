import { getAuth } from "@/lib/auth/current";
import { complianceCsv } from "@/server/corporate/compliance";

/** Relatório de conformidade em CSV, respeitando o escopo do responsável. */
export async function GET(req: Request, { params }: { params: Promise<{ orgId: string }> }) {
  const ctx = await getAuth();
  if (!ctx || (ctx.mfaEnabled && !ctx.mfaVerified)) return new Response("Não autenticado.", { status: 401 });
  const { orgId } = await params;
  const sp = new URL(req.url).searchParams;
  const f = Object.fromEntries(["unitId", "departmentId", "jobRoleId", "status", "q"].map((k) => [k, sp.get(k) || undefined]));
  try {
    const csv = await complianceCsv(ctx, orgId, f);
    return new Response(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="conformidade-${new Date().toISOString().slice(0, 10)}.csv"`, "cache-control": "no-store" } });
  } catch {
    return new Response("Sem permissão.", { status: 403 });
  }
}
