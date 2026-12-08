import { handleExternalWebhook } from "@/server/external-sales";

/** Vendas da Hotmart, Kiwify e Eduzz. Origem conferida por token/assinatura; processamento idempotente. */
export async function POST(req: Request, { params }: { params: Promise<{ provider: string; key: string }> }) {
  const { provider, key } = await params;
  const body = await req.text();
  if (body.length > 256 * 1024) return Response.json({ error: "Corpo grande demais." }, { status: 413 });
  const r = await handleExternalWebhook(provider, key, { url: req.url, headers: req.headers, body });
  return Response.json({ message: r.message }, { status: r.status });
}
