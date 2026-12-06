import { getAuth } from "@/lib/auth/current";
import { exportMyData } from "@/server/users";

export async function GET() {
  const ctx = await getAuth();
  if (!ctx || (ctx.mfaEnabled && !ctx.mfaVerified)) return new Response("Não autenticado", { status: 401 });
  const data = await exportMyData(ctx);
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="meus-dados-nexo-academy.json"`,
      "Cache-Control": "no-store",
    },
  });
}
