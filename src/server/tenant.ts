import { db } from "@/lib/db";

const withBranding = { branding: true } as const;

/**
 * Identifica a empresa (tenant) do site público pelo endereço acessado:
 * 1) domínio próprio verificado; 2) subdomínio da plataforma (slug.PLATFORM_BASE_DOMAIN);
 * 3) empresa padrão da instalação. Empresas suspensas nunca são servidas.
 */
export async function resolvePublicCompany(host: string | null | undefined) {
  const domain = host?.split(":")[0]?.toLowerCase().replace(/\.$/, "");
  if (domain) {
    const byDomain = await db.company.findFirst({ where: { customDomain: domain, status: "ACTIVE" }, include: withBranding });
    if (byDomain) return byDomain;
    const base = (process.env.PLATFORM_BASE_DOMAIN ?? "").trim().toLowerCase();
    if (base && domain.endsWith(`.${base}`)) {
      const slug = domain.slice(0, -(base.length + 1));
      if (slug && !slug.includes(".")) {
        const bySub = await db.company.findFirst({ where: { slug, status: "ACTIVE" }, include: withBranding });
        if (bySub) return bySub;
      }
    }
  }
  const slug = process.env.DEFAULT_COMPANY_SLUG ?? "resgate-e-combate";
  const bySlug = await db.company.findFirst({ where: { slug, status: "ACTIVE" }, include: withBranding });
  if (bySlug) return bySlug;
  return db.company.findFirst({ where: { status: "ACTIVE" }, orderBy: { createdAt: "asc" }, include: withBranding });
}

/** White-label: a marca da plataforma some só quando a empresa pediu e o plano permite (uso interno: permitido). */
export async function showPlatformBrand(companyId: string | null | undefined) {
  if (!companyId) return true;
  const [b, sub] = await Promise.all([
    db.branding.findUnique({ where: { companyId }, select: { hidePlatformBrand: true } }),
    db.companySubscription.findUnique({ where: { companyId }, select: { status: true, plan: { select: { whiteLabel: true } } } }),
  ]);
  if (!b?.hidePlatformBrand) return true;
  return !!sub && (sub.status === "CANCELLED" || !sub.plan.whiteLabel);
}

/**
 * Endereço público de uma empresa, para links em e-mails: domínio próprio, senão subdomínio da plataforma,
 * senão o endereço da instalação (APP_URL), que serve a empresa padrão.
 */
export function companyBaseUrl(company: { slug: string; customDomain: string | null }) {
  const app = (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
  const proto = app.startsWith("http://") ? "http" : "https";
  if (company.customDomain) return `${proto}://${company.customDomain}`;
  const base = (process.env.PLATFORM_BASE_DOMAIN ?? "").trim().toLowerCase();
  const defaultSlug = process.env.DEFAULT_COMPANY_SLUG ?? "resgate-e-combate";
  if (base && company.slug !== defaultSlug) return `${proto}://${company.slug}.${base}`;
  return app;
}
