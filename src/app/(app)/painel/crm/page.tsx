import {requirePermission} from "@/lib/auth/current";
import {listLeads} from "@/server/crm";
import {CrmBoard} from "./board";
export const metadata={title:"CRM comercial"};
export default async function CrmPage(){const ctx=await requirePermission("sales.manage");const rows=await listLeads(ctx);return <CrmBoard leads={rows.map(r=>({...r,followUp:r.followUp?.toISOString().slice(0,10)??"",createdAt:r.createdAt.toISOString(),updatedAt:r.updatedAt.toISOString()}))}/>;}
