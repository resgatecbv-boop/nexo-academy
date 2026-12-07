import { requirePermission } from "@/lib/auth/current";
import { getBranding, logoUrl } from "@/server/branding";
import { PageHeader } from "@/components/ui";
import { companySubscription } from "@/server/saas/limits";
import { db } from "@/lib/db";
import { imageUrl } from "@/server/sales-images";
import { LearningEditor } from "./learning-editor";
import { BrandingEditor } from "./editor";
import { SalesSettings } from "./sales-settings";
import { companyTz } from "@/server/mentorship/mentors";
import { zonedParts } from "@/lib/tz";

export const metadata = { title: "Identidade visual" };

export default async function BrandingPage() {
  const ctx = await requirePermission("company.branding");
  const [b, sub, tz] = await Promise.all([getBranding(ctx.companyId!), companySubscription(ctx.companyId!), companyTz(ctx.companyId!)]);
  const courses = await db.course.findMany({where:{companyId:ctx.companyId!,status:"PUBLISHED",isTemplate:false},select:{id:true,title:true,coverKey:true,coverVersion:true},orderBy:{title:"asc"}});
  const whiteLabel = !sub || (sub.status !== "CANCELLED" && sub.plan.whiteLabel);
  return (
    <>
      <PageHeader title="Identidade visual" description="Logotipo, cores e tema aplicados ao painel, ao site e às áreas dos alunos desta empresa." />
      <BrandingEditor b={{ displayName: b.displayName, tagline: b.tagline ?? "", primaryColor: b.primaryColor, secondaryColor: b.secondaryColor, accentColor: b.accentColor, defaultTheme: b.defaultTheme, logo: logoUrl(b), hidePlatformBrand: b.hidePlatformBrand, whiteLabel }} />
      <div className="mt-4"><LearningEditor v={{title:b.learningTitle,subtitle:b.learningSubtitle,featuredId:b.learningFeaturedCourseId ?? "",groupByCategory:b.learningGroupByCategory,courses:courses.map(c=>({id:c.id,title:c.title,image:imageUrl("curso",c.id,c.coverKey,c.coverVersion)}))}} /></div>
      <div className="mt-4 max-w-4xl">
        <SalesSettings v={{ salesHighlight: b.salesHighlight, salesBackground: b.salesBackground, salesWhatsapp: b.salesWhatsapp ?? "", salesWhatsappText: b.salesWhatsappText ?? "", offerEndsAt: localInput(b.offerEndsAt, tz), offerLabel: b.offerLabel }} />
      </div>
    </>
  );
}

/** Data no fuso da empresa no formato do campo datetime-local. */
function localInput(d: Date | null, tz: string) {
  if (!d) return "";
  const p = zonedParts(d, tz);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}
