"use server";
import { revalidatePath } from "next/cache";
import { requireAuth } from "@/lib/auth/current";
import { toActionState, type ActionState } from "@/lib/errors";
import { saveCampaigns } from "@/server/catalog-campaigns";
export async function saveCampaignsAction(_:ActionState,fd:FormData):Promise<ActionState>{
 try{
  const ctx=await requireAuth();
  const rows=Array.from({length:5},(_,i)=>({title:String(fd.get("title"+i)??"").trim(),subtitle:String(fd.get("subtitle"+i)??""),courseId:String(fd.get("course"+i)??""),enabled:fd.get("enabled"+i)==="on"})).filter(c=>c.title);
  await saveCampaigns(ctx,rows);
  revalidatePath("/aprender/catalogo"); revalidatePath("/painel/identidade-visual");
  return {ok:true,message:"Campanhas atualizadas."};
 }catch(e){return toActionState(e);}
}
