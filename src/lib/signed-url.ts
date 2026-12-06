import { createHmac } from "node:crypto";
import { safeEqual } from "@/lib/crypto";

/**
 * Links temporários para arquivos privados. A assinatura cobre o arquivo, a
 * variante, o usuário e a expiração; só é gerada depois da checagem de acesso.
 */
function key() {
  const raw = process.env.APP_ENCRYPTION_KEY;
  if (!raw) throw new Error("APP_ENCRYPTION_KEY não configurada.");
  return createHmac("sha256", Buffer.from(raw, "base64")).update("signed-url-v1").digest();
}

function sign(payload: string) {
  return createHmac("sha256", key()).update(payload).digest("base64url");
}

export function signedFileUrl(assetId: string, variant: string, userId: string, ttlSeconds = 3600) {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const sig = sign(`${assetId}|${variant}|${userId}|${exp}`);
  return `/api/arquivos/${assetId}/${variant}?u=${encodeURIComponent(userId)}&exp=${exp}&sig=${sig}`;
}

export function verifySignedUrl(assetId: string, variant: string, params: URLSearchParams): { userId: string } | null {
  const u = params.get("u"), exp = Number(params.get("exp")), sig = params.get("sig");
  if (!u || !sig || !Number.isFinite(exp) || exp < Date.now() / 1000) return null;
  return safeEqual(sign(`${assetId}|${variant}|${u}|${exp}`), sig) ? { userId: u } : null;
}
