import { requirePermission } from "@/lib/auth/current";
import { getBranding, logoUrl } from "@/server/branding";
import { PageHeader } from "@/components/ui";
import { companySubscription } from "@/server/saas/limits";
import { BrandingEditor } from "./editor";

export const metadata = { title: "Identidade visual" };

export default async function BrandingPage() {
  const ctx = await requirePermission("company.branding");
  const [b, sub] = await Promise.all([getBranding(ctx.companyId!), companySubscription(ctx.companyId!)]);
  const whiteLabel = !sub || (sub.status !== "CANCELLED" && sub.plan.whiteLabel);
  return (
    <>
      <PageHeader title="Identidade visual" description="Logotipo, cores e tema aplicados ao painel, ao site e às áreas dos alunos desta empresa." />
      <BrandingEditor b={{ displayName: b.displayName, tagline: b.tagline ?? "", primaryColor: b.primaryColor, secondaryColor: b.secondaryColor, accentColor: b.accentColor, defaultTheme: b.defaultTheme, logo: logoUrl(b), hidePlatformBrand: b.hidePlatformBrand, whiteLabel }} />
    </>
  );
}
