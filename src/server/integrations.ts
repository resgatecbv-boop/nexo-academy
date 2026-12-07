import "server-only";
import {z} from "zod";
import {db} from "@/lib/db";
import {assertCan,can,type AuthContext} from "@/lib/rbac/context";
import {AppError,forbidden,notFound} from "@/lib/errors";
import {randomToken,sha256} from "@/lib/crypto";
import {rateLimit} from "@/lib/ratelimit";
import {audit} from "@/lib/audit";
import {INTEGRATION_SCOPES,type IntegrationScope} from "@/lib/integration-scopes";
function company(ctx:AuthContext){assertCan(ctx,"company.settings");if(!ctx.companyId)throw forbidden("Selecione uma empresa.");return ctx.companyId;}
const allowed=(ctx:AuthContext,scope:IntegrationScope)=>scope==="courses.read"?can(ctx,"courses.read")&&can(ctx,"courses.manage_all"):scope==="enrollments.read"?can(ctx,"students.read_all"):can(ctx,"finance.read");
export async function listKeys(ctx:AuthContext){const companyId=company(ctx);return db.integrationKey.findMany({where:{companyId},orderBy:{createdAt:"desc"},select:{id:true,label:true,prefix:true,scopes:true,createdAt:true,expiresAt:true,revokedAt:true}});}
export async function createKey(ctx:AuthContext,input:unknown){const companyId=company(ctx);const d=z.object({label:z.string().trim().min(2).max(80),scopes:z.array(z.enum(INTEGRATION_SCOPES)).min(1).max(3)}).parse(input);if(!d.scopes.every(s=>allowed(ctx,s)))throw forbidden("Permissão insuficiente para estes escopos.");const token="nexo_"+randomToken(32);const prefix=token.slice(0,14);await db.$transaction(async tx=>{const row=await tx.integrationKey.create({data:{companyId,label:d.label,scopes:[...new Set(d.scopes)],prefix,tokenHash:sha256(token),expiresAt:new Date(Date.now()+90*86400000)}});await audit({action:"integration.key_created",companyId,actorUserId:ctx.userId,entityType:"integrationKey",entityId:row.id,metadata:{scopes:row.scopes},ip:ctx.ip,userAgent:ctx.userAgent},tx);});return token;}
export async function revokeKey(ctx:AuthContext,id:string){const companyId=company(ctx);await db.$transaction(async tx=>{const row=await tx.integrationKey.updateMany({where:{id,companyId,revokedAt:null},data:{revokedAt:new Date()}});if(row.count!==1)throw notFound();await audit({action:"integration.key_revoked",companyId,actorUserId:ctx.userId,entityType:"integrationKey",entityId:id,ip:ctx.ip,userAgent:ctx.userAgent},tx);});}
export async function integrationAuth(req:Request,scope:IntegrationScope){const auth=req.headers.get("authorization")??"";const match=/^Bearer (nexo_[A-Za-z0-9_-]{43})$/.exec(auth);if(!match)throw new AppError("UNAUTHENTICATED","Credencial inválida.");const key=await db.integrationKey.findUnique({where:{tokenHash:sha256(match[1])},include:{company:{select:{status:true}}}});if(!key||key.revokedAt||key.expiresAt<=new Date()||key.company.status!=="ACTIVE")throw new AppError("UNAUTHENTICATED","Credencial inválida.");if(!key.scopes.includes(scope))throw forbidden();await rateLimit("integration:"+key.id,120,60000);return key.companyId;}
