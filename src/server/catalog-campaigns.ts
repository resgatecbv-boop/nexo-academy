import { z } from "zod";
import { db } from "@/lib/db";
import { assertCan, type AuthContext } from "@/lib/rbac/context";
import { getBranding } from "@/server/branding";
import { audit } from "@/lib/audit";

const schema = z.array(z.object({
  title: z.string().trim().min(1).max(100),
  subtitle: z.string().trim().max(240),
  courseId: z.string().trim().max(100),
  enabled: z.boolean(),
})).max(5);
export type Campaign = z.infer<typeof schema>[number];
export async function getCampaigns(companyId: string): Promise<Campaign[]> {
  const b=await db.branding.findUnique({where:{companyId},select:{catalogCampaigns:true}});
  const result=schema.safeParse(b?.catalogCampaigns);
  return result.success ? result.data : [];
}
export async function saveCampaigns(ctx: AuthContext, raw: unknown) {
  assertCan(ctx,"company.branding");
  const companyId=ctx.companyId!;
  const data=schema.parse(raw);
  const ids=[...new Set(data.map(c=>c.courseId).filter(Boolean))];
  if(ids.length && await db.course.count({where:{companyId,id:{in:ids},isTemplate:false}})!==ids.length) throw new Error("Curso inválido para esta empresa.");
  await getBranding(companyId);
  await db.$transaction(async tx=>{
    await tx.branding.update({where:{companyId},data:{catalogCampaigns:data}});
    await audit({action:"branding.updated",companyId,actorUserId:ctx.userId,entityType:"branding",entityId:companyId,metadata:{campaigns:data.length},ip:ctx.ip,userAgent:ctx.userAgent},tx);
  });
}
