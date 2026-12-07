"use server";
import {requireAuth} from "@/lib/auth/current";
import {toActionState,type ActionState} from "@/lib/errors";
import {createKey,revokeKey} from "@/server/integrations";
import {revalidatePath} from "next/cache";
export type KeyState={token?:string;error?:string};
export async function createKeyAction(_:KeyState,fd:FormData):Promise<KeyState>{try{const token=await createKey(await requireAuth(),{label:fd.get("label"),scopes:fd.getAll("scopes")});revalidatePath("/painel/integracoes");return {token};}catch(e){return {error:toActionState(e)?.error??"Falha ao gerar credencial."};}}
export async function revokeKeyAction(_:ActionState,fd:FormData):Promise<ActionState>{try{await revokeKey(await requireAuth(),String(fd.get("id")??""));revalidatePath("/painel/integracoes");return {ok:true,message:"Credencial revogada."};}catch(e){return toActionState(e);}}
