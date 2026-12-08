import { NextResponse, type NextRequest } from "next/server";

/**
 * Política de segurança de conteúdo (CSP) com nonce por requisição: só os scripts
 * da própria aplicação executam. Vídeos incorporados vêm apenas do YouTube (sem cookies) e do Vimeo.
 */
/**
 * Pixel do Facebook (Meta) e tag do Google, que a empresa liga em Configurações e o visitante aceita
 * no aviso de cookies. Os scripts deles só rodam porque são inseridos por um script com nonce
 * ('strict-dynamic'); estes endereços só liberam o envio das medições.
 */
const ADS_HOSTS = [
  "https://www.facebook.com",
  "https://*.google-analytics.com",
  "https://*.analytics.google.com",
  "https://*.googletagmanager.com",
  "https://*.g.doubleclick.net",
  "https://www.google.com",
  "https://www.google.com.br",
].join(" ");

export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const dev = process.env.NODE_ENV === "development";
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    // Estilos em atributo (cores da marca, barras de progresso) exigem 'unsafe-inline' em style-src.
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' blob: data: ${ADS_HOSTS}`,
    "media-src 'self' blob:",
    "font-src 'self' data:",
    `connect-src 'self' ${ADS_HOSTS} https://connect.facebook.net`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "frame-src https://www.youtube-nocookie.com https://player.vimeo.com https://*.tv.pandavideo.com.br https://*.tv.pandavideo.com https://td.doubleclick.net https://www.googletagmanager.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self' https://*.mercadopago.com.br https://*.mercadopago.com",
    "frame-ancestors 'none'",
    ...(dev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", csp);
  const res = NextResponse.next({ request: { headers } });
  res.headers.set("Content-Security-Policy", csp);
  return res;
}

export const config = {
  matcher: [
    {
      source: "/((?!api|_next/static|_next/image|favicon.ico|brand|sw.js|icon.png|manifest.webmanifest).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
