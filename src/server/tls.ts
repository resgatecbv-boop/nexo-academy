import { db } from "@/lib/db";

/** Domínios para os quais esta instalação aceita emitir certificado HTTPS (ver api/tls/permitir). */
export async function tlsAllowed(domain: string): Promise<boolean> {
  if (!domain || domain.length > 253 || !/^[a-z0-9.-]+$/.test(domain)) return false;
  try {
    if (new URL(process.env.APP_URL ?? "").hostname.toLowerCase() === domain) return true;
  } catch { /* APP_URL inválida: segue para as outras regras */ }
  const verified = await db.companyDomain.findFirst({ where: { domain, status: "VERIFIED", company: { status: "ACTIVE" } }, select: { id: true } });
  if (verified) return true;
  const base = (process.env.PLATFORM_BASE_DOMAIN ?? "").trim().toLowerCase();
  if (base && domain.endsWith(`.${base}`)) {
    const slug = domain.slice(0, -(base.length + 1));
    if (slug && !slug.includes(".")) return !!(await db.company.findFirst({ where: { slug, status: "ACTIVE" }, select: { id: true } }));
  }
  return false;
}
