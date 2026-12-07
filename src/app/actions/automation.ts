"use server";
import {requireAuth} from "@/lib/auth/current";
import {toActionState,type ActionState} from "@/lib/errors";
import {setCrmReminder} from "@/server/automation";
import {revalidatePath} from "next/cache";
export async function updateAutomationAction(_:ActionState,fd:FormData):Promise<ActionState>{try{await setCrmReminder(await requireAuth(),fd.get("enabled")==="on");revalidatePath("/painel/automacoes");return {ok:true,message:"Configuração salva."};}catch(e){return toActionState(e);}}
