export const INTEGRATION_SCOPES=["courses.read","enrollments.read","orders.read"] as const;
export type IntegrationScope=typeof INTEGRATION_SCOPES[number];
export const INTEGRATION_LABELS:Record<IntegrationScope,string>={"courses.read":"Cursos publicados","enrollments.read":"Matrículas e progresso (sem dados de contato)","orders.read":"Pedidos (sem dados de contato ou pagamento)"};
