/**
 * Ambiente de demonstração (DEMO_MODE=true): servidor em modo produção, mas com simuladores de
 * pagamento, repasse e IA liberados e um aviso visível em todas as telas. Só para testes com
 * dados fictícios. Nunca ligue numa instalação real: qualquer pessoa "compra" sem pagar.
 */
export const demoMode = () => process.env.DEMO_MODE === "true";

/** Simuladores são permitidos fora de produção ou no ambiente de demonstração. */
export const simulatorsAllowed = () => process.env.NODE_ENV !== "production" || demoMode();
