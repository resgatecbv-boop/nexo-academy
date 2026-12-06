import { NextResponse, type NextRequest } from "next/server";
import { resolvePublicCompany } from "@/server/tenant";
import { AFF_COOKIE, recordClick } from "@/server/marketplace/affiliates";

/** Link de afiliado: /a/CODIGO?c=slug-do-curso. Registra o clique e guarda a indicação em cookie. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const company = await resolvePublicCompany(req.headers.get("host"));
  const slug = req.nextUrl.searchParams.get("c");
  const safeCode = /^[A-Za-z0-9]{4,20}$/.test(code) ? code : "";
  const safeSlug = slug && /^[a-z0-9-]{1,120}$/.test(slug) ? slug : null;
  if (!company || !safeCode) return NextResponse.redirect(new URL("/cursos", req.url));
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || null;
  const r = await recordClick(company.id, safeCode, safeSlug, ip, req.headers.get("user-agent"));
  const res = NextResponse.redirect(new URL(r.target, req.url));
  if (r.partnerCode) {
    res.cookies.set(AFF_COOKIE, r.partnerCode, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: r.days * 86_400, path: "/" });
  }
  return res;
}
