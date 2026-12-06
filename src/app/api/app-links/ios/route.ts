/**
 * Apple App Site Association: links universais para um futuro aplicativo iOS.
 * Só responde quando APPLE_TEAM_ID e IOS_BUNDLE_ID estiverem configurados.
 */
export function GET() {
  const team = process.env.APPLE_TEAM_ID?.trim(), bundle = process.env.IOS_BUNDLE_ID?.trim();
  if (!team || !bundle || !/^[A-Z0-9]{10}$/.test(team)) return new Response("Não configurado.", { status: 404 });
  const appID = `${team}.${bundle}`;
  return Response.json({
    applinks: { details: [{ appIDs: [appID], components: [{ "/": "/painel*" }, { "/": "/aprender*" }, { "/": "/certificados*" }, { "/": "/validar/*" }, { "/": "/cursos/*" }] }] },
    webcredentials: { apps: [appID] },
  }, { headers: { "cache-control": "public, max-age=3600" } });
}
