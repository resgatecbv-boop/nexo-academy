export const CRM_STAGES=["NEW","CONTACTED","PROPOSAL","NEGOTIATION","WON","LOST"] as const;
export type CrmStageValue=typeof CRM_STAGES[number];
export const CRM_LABELS:Record<CrmStageValue,string>={NEW:"Novos contatos",CONTACTED:"Contato realizado",PROPOSAL:"Proposta enviada",NEGOTIATION:"Negociação",WON:"Ganho",LOST:"Perdido"};
