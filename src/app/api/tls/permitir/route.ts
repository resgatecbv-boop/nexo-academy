import { tlsAllowed } from "@/server/tls";

/**
 * Consulta do Caddy antes de emitir um certificado HTTPS sob demanda ("on_demand_tls ask").
 * Só autoriza endereços que pertencem a esta instalação: o domínio principal (APP_URL),
 * domínios próprios já verificados por TXT e subdomínios de empresas ativas (PLATFORM_BASE_DOMAIN).
 * Assim ninguém consegue fazer o servidor pedir certificados para domínios alheios.
 */
export async function GET(req: Request) {
  const domain = (new URL(req.url).searchParams.get("domain") ?? "").trim().toLowerCase().replace(/\.$/, "");
  return (await tlsAllowed(domain)) ? new Response("ok") : new Response("não autorizado", { status: 403 });
}
