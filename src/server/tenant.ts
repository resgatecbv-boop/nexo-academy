import { db } from "@/lib/db";

/**
 * Identifica a empresa (tenant) do site público pelo domínio. Domínios
 * personalizados são cadastrados na empresa; os demais caem na empresa padrão.
 */
export async function resolvePublicCompany(host: string | null | undefined) {
  const domain = host?.split(":")[0]?.toLowerCase();
  if (domain) {
    const byDomain = await db.company.findFirst({
      where: { customDomain: domain, status: "ACTIVE" },
      include: { branding: true },
    });
    if (byDomain) return byDomain;
  }
  const slug = process.env.DEFAULT_COMPANY_SLUG ?? "resgate-e-combate";
  const bySlug = await db.company.findFirst({ where: { slug, status: "ACTIVE" }, include: { branding: true } });
  if (bySlug) return bySlug;
  return db.company.findFirst({ where: { status: "ACTIVE" }, orderBy: { createdAt: "asc" }, include: { branding: true } });
}
