"use client";
import {ActionForm,SubmitButton} from "@/components/form";
import {updateAutomationAction} from "@/app/actions/automation";
export function AutomationSettings({enabled}:{enabled:boolean}){return <ActionForm action={updateAutomationAction}>{()=> <><label className="flex items-center gap-3 text-sm"><input name="enabled" type="checkbox" defaultChecked={enabled}/>Ativar lembretes internos de retorno do CRM</label><SubmitButton>Salvar configuração</SubmitButton></>}</ActionForm>;}
