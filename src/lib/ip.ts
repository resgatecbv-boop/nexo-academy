/**
 * IP do cliente para limites de requisição e auditoria.
 * O primeiro item de X-Forwarded-For é escolhido pelo próprio cliente e pode ser falsificado;
 * por isso lemos a partir da direita, pulando os proxies confiáveis (TRUSTED_PROXY_HOPS, padrão 1:
 * um balanceador/proxy reverso na frente da aplicação).
 */
export function clientIp(h: Headers): string | null {
  const hops = Math.max(1, Number(process.env.TRUSTED_PROXY_HOPS ?? 1) || 1);
  const list = (h.get("x-forwarded-for") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (list.length) return list[Math.max(0, list.length - hops)];
  return h.get("x-real-ip")?.trim() || null;
}
