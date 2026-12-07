import { MercadoPagoProvider } from "./mercadopago";
import { SimulatorProvider } from "./simulator";
import { PaymentConfigError, type PaymentProvider } from "./types";
import { simulatorsAllowed } from "@/lib/demo";

export * from "./types";
export { SimulatorProvider };

/**
 * Provedor de pagamento configurado por variáveis de ambiente.
 * - PAYMENT_PROVIDER=mercadopago + MP_ACCESS_TOKEN + MP_WEBHOOK_SECRET (+ PAYMENT_ENV=sandbox|production)
 * - PAYMENT_PROVIDER=simulador: somente fora de produção.
 * Sem configuração válida, o checkout fica indisponível (não há cobrança fictícia).
 */
export function getPaymentProvider(): PaymentProvider {
  const p = process.env.PAYMENT_PROVIDER;
  if (p === "mercadopago") {
    const token = process.env.MP_ACCESS_TOKEN;
    if (!token) throw new PaymentConfigError("MP_ACCESS_TOKEN não configurado.");
    return new MercadoPagoProvider(token, process.env.MP_WEBHOOK_SECRET, process.env.PAYMENT_ENV);
  }
  if (p === "simulador") {
    if (!simulatorsAllowed()) throw new PaymentConfigError("O simulador de pagamentos não pode ser usado em produção.");
    return new SimulatorProvider();
  }
  throw new PaymentConfigError("Nenhum provedor de pagamento configurado.");
}

export function paymentsAvailable() {
  try { getPaymentProvider(); return true; } catch { return false; }
}

export function providerByName(name: string): PaymentProvider | null {
  try {
    const p = getPaymentProvider();
    return p.name === name ? p : null;
  } catch { return null; }
}
