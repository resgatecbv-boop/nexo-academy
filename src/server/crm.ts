import "server-only";
import {z} from "zod";
import {db} from "@/lib/db";
import {assertCan,type AuthContext} from "@/lib/rbac/context";
import {forbidden,notFound,invalid} from "@/lib/errors";
import {audit} from "@/lib/audit";
import {CRM_STAGES} from "@/lib/crm";
function scope(ctx:AuthContext){assertCan(ctx,"sales.manage");if(!ctx.companyId)throw forbidden("Selecione uma empresa.");return ctx.companyId;}
const optional=(max:number)=>z.string().trim().max(max).transform(v=>v||null);
export async function listLeads(ctx:AuthContext){return db.crmLead.findMany({where:{companyId:scope(ctx)},orderBy:{updatedAt:"desc"}});}
export async function saveLead(ctx:AuthContext,input:unknown){
 const companyId=scope(ctx);
 const d=z.object({id:optional(80),name:z.string().trim().min(2).max(120),email:z.union([z.literal(""),z.string().trim().email().max(254)]).transform(v=>v||null),phone:optional(40),interest:z.string().trim().min(2).max(200),source:optional(100),valueCents:z.number().int().min(0).max(1000000000),followUp:z.union([z.literal(""),z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]),notes:optional(2000)}).parse(input);
 const followUp=d.followUp?new Date(d.followUp+"T00:00:00Z"):null;
 if(followUp&&(isNaN(followUp.getTime())||followUp.toISOString().slice(0,10)!==d.followUp))throw invalid("Data inválida.");
 const {id,...rest}=d;
 return db.$transaction(async tx=>{const data={...rest,followUp};const row=id?await tx.crmLead.updateMany({where:{id,companyId},data}):await tx.crmLead.create({data:{...data,companyId}});if(id&&"count" in row&&row.count!==1)throw notFound();await audit({action:id?"crm.updated":"crm.created",companyId,actorUserId:ctx.userId,entityType:"crmLead",entityId:id??("id" in row?row.id:""),ip:ctx.ip,userAgent:ctx.userAgent},tx);});
}
export async function moveLead(ctx:AuthContext,id:string,stage:unknown){const companyId=scope(ctx);const next=z.enum(CRM_STAGES).parse(stage);await db.$transaction(async tx=>{const r=await tx.crmLead.updateMany({where:{id,companyId},data:{stage:next}});if(r.count!==1)throw notFound();await audit({action:"crm.stage_changed",companyId,actorUserId:ctx.userId,entityType:"crmLead",entityId:id,metadata:{stage:next},ip:ctx.ip,userAgent:ctx.userAgent},tx);});}
