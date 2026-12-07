import { simulatorsAllowed } from "@/lib/demo";
import { randomUUID } from "node:crypto";

/**
 * Provedor de contas de recebimento e repasses (subcontas/contas conectadas).
 * - PAYOUT_PROVIDER=simulador: somente fora de produção; não movimenta dinheiro.
 * Integrações reais (contas conectadas do Mercado Pago, subcontas do Asaas) exigem
 * credenciais e homologação do provedor e entram aqui pela mesma interface.
 * Sem provedor configurado, a financeira registra o repasse feito no painel do provedor
 * (modo manual, com o comprovante).
 */
export interface PayoutProvider {
  readonly name: string;
  readonly label: string;
  readonly testMode: boolean;
  /** Cria ou vincula a conta de recebimento do parceiro no provedor (o provedor faz a validação cadastral). */
  connectAccount(p: { partnerId: string; name: string; documentType: string }): Promise<{ accountId: string; status: "PENDING" | "ACTIVE" }>;
  /** Transfere para a conta do parceiro. Idempotente pela chave informada. */
  transfer(accountId: string, amountCents: number, idempotencyKey: string): Promise<{ ref: string }>;
}

class SimulatorPayouts implements PayoutProvider {
  readonly name = "simulador";
  readonly label = "Simulador de repasses (desenvolvimento)";
  readonly testMode = true;
  private static done = new Map<string, string>();
  async connectAccount(p: { partnerId: string }) {
    return { accountId: `sim-acc-${p.partnerId.slice(-8)}`, status: "ACTIVE" as const };
  }
  async transfer(accountId: string, amountCents: number, key: string) {
    if (!accountId.startsWith("sim-acc-")) throw new Error("Conta inexistente no simulador.");
    if (amountCents <= 0) throw new Error("Valor inválido.");
    const prev = SimulatorPayouts.done.get(key);
    if (prev) return { ref: prev };
    const ref = `sim-tr-${randomUUID().slice(0, 12)}`;
    SimulatorPayouts.done.set(key, ref);
    return { ref };
  }
}

export function getPayoutProvider(): PayoutProvider | null {
  if (process.env.PAYOUT_PROVIDER === "simulador" && simulatorsAllowed()) return new SimulatorPayouts();
  return null;
}
