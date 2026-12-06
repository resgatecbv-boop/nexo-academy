/**
 * Digital Asset Links (Android): permite publicar o aplicativo na Play Store como Trusted Web Activity
 * abrindo este site em tela cheia. Só responde quando o pacote e a impressão digital da chave de assinatura
 * estiverem configurados (ANDROID_PACKAGE_NAME e ANDROID_SHA256_FINGERPRINTS).
 */
export function GET() {
  const pkg = process.env.ANDROID_PACKAGE_NAME?.trim();
  const fps = (process.env.ANDROID_SHA256_FINGERPRINTS ?? "").split(",").map((s) => s.trim().toUpperCase()).filter((s) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(s));
  if (!pkg || !fps.length) return new Response("Não configurado.", { status: 404 });
  return Response.json([{ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: pkg, sha256_cert_fingerprints: fps } }], { headers: { "cache-control": "public, max-age=3600" } });
}
