import "server-only";
import { z } from "zod";
import { db } from "@/lib/db";
import { assertCan, type AuthContext } from "@/lib/rbac/context";
import { invalid, forbidden } from "@/lib/errors";
import { audit } from "@/lib/audit";
import { getBranding } from "@/server/branding";
export async function learningBrand(companyId: string | null | undefined) {
  const b = companyId ? await db.branding.findUnique({where:{companyId}}) : null;
  const featured = companyId && b?.learningFeaturedCourseId ? await db.course.findFirst({where:{id:b.learningFeaturedCourseId,companyId,status:"PUBLISHED",isTemplate:false,OR:[{publishAt:null},{publishAt:{lte:new Date()}}]},select:{id:true,title:true,coverKey:true,coverVersion:true}}) : null;
  return { title:b?.learningTitle ?? "Conhecimento que transforma.", subtitle:b?.learningSubtitle ?? "Continue sua formação, descubra novos cursos e conquiste seus objetivos.", featured, groupByCategory:b?.learningGroupByCategory ?? true };
}
export async function saveLearningBrand(ctx:AuthContext, input:unknown) {
  assertCan(ctx,"company.branding");
  const companyId=ctx.companyId;
  if(!companyId) throw forbidden("Selecione uma empresa.");
  const d=z.object({learningTitle:z.string().trim().min(3).max(100),learningSubtitle:z.string().trim().max(300),learningFeaturedCourseId:z.string().max(80).transform(v=>v||null),learningGroupByCategory:z.boolean()}).parse(input);
  if(d.learningFeaturedCourseId && !await db.course.findFirst({where:{id:d.learningFeaturedCourseId,companyId,status:"PUBLISHED",isTemplate:false},select:{id:true}})) throw invalid("Escolha um curso publicado desta empresa.");
  await getBranding(companyId);
  await db.$transaction(async tx=>{
    await tx.branding.update({where:{companyId},data:d});
    await audit({action:"branding.learning_updated",companyId,actorUserId:ctx.userId,entityType:"branding",entityId:companyId,metadata:d,ip:ctx.ip,userAgent:ctx.userAgent},tx);
  });
}
