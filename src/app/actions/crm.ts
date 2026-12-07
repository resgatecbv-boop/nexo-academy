"use server";
import {requireAuth} from "@/lib/auth/current";
import {toActionState,type ActionState,invalid} from "@/lib/errors";
import {revalidatePath} from "next/cache";
import {saveLead,moveLead} from "@/server/crm";
export async function saveLeadAction(_:ActionState,fd:FormData):Promise<ActionState>{try{const ctx=await requireAuth();const raw=String(fd.get("value")??"0").trim().replace(",",".");if(!/^\d+(\.\d{1,2})?$/.test(raw))throw invalid("Informe um valor válido.");await saveLead(ctx,{id:String(fd.get("id")??""),name:fd.get("name"),email:String(fd.get("email")??""),phone:String(fd.get("phone")??""),interest:fd.get("interest"),source:String(fd.get("source")??""),valueCents:Math.round(Number(raw)*100),followUp:String(fd.get("followUp")??""),notes:String(fd.get("notes")??"")});revalidatePath("/painel/crm");return {ok:true,message:"Oportunidade salva."};}catch(e){return toActionState(e);}}
export async function moveLeadAction(_:ActionState,fd:FormData):Promise<ActionState>{try{await moveLead(await requireAuth(),String(fd.get("id")??""),fd.get("stage"));revalidatePath("/painel/crm");return {ok:true,message:"Etapa atualizada."};}catch(e){return toActionState(e);}}
