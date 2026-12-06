/** Reconhece links do YouTube e do Vimeo e gera a URL de incorporação. */
export function parseEmbedUrl(raw: string): { provider: "youtube" | "vimeo"; id: string; canonical: string; embed: string } | null {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return null; }
  const host = u.hostname.replace(/^www\.|^m\./, "");
  let m: RegExpMatchArray | null;
  if (host === "youtu.be" && (m = u.pathname.match(/^\/([\w-]{11})/))) return yt(m[1]);
  if ((host === "youtube.com" || host === "youtube-nocookie.com")) {
    const v = u.searchParams.get("v");
    if (v && /^[\w-]{11}$/.test(v)) return yt(v);
    if ((m = u.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]{11})/))) return yt(m[1]);
  }
  if ((host === "vimeo.com" || host === "player.vimeo.com") && (m = u.pathname.match(/(?:\/video)?\/(\d{6,12})(?:\/([0-9a-f]{6,20}))?/))) {
    const hash = m[2] ? `?h=${m[2]}` : (u.searchParams.get("h") ? `?h=${u.searchParams.get("h")}` : "");
    return { provider: "vimeo", id: m[1], canonical: `https://vimeo.com/${m[1]}${m[2] ? "/" + m[2] : ""}`, embed: `https://player.vimeo.com/video/${m[1]}${hash}` };
  }
  return null;
}

function yt(id: string) {
  return { provider: "youtube" as const, id, canonical: `https://www.youtube.com/watch?v=${id}`, embed: `https://www.youtube-nocookie.com/embed/${id}?rel=0` };
}
