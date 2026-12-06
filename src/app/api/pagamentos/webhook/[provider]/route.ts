import { handleWebhook } from "@/server/commerce";

/** Notificações dos provedores de pagamento. Assinatura validada; processamento idempotente. */
export async function POST(req: Request, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const body = await req.text();
  if (body.length > 64 * 1024) return Response.json({ error: "Corpo grande demais." }, { status: 413 });
  const r = await handleWebhook(provider, { url: req.url, headers: req.headers, body });
  return Response.json({ message: r.message }, { status: r.status });
}
