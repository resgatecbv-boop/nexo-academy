import { createHmac } from "node:crypto";
import { safeEqual } from "@/lib/crypto";
import type { CheckoutInput, PaymentProvider, PaymentStatusCode, ProviderPayment, ProviderSubscription, ProviderSubscriptionCharge, SubscriptionInput, WebhookParse } from "./types";

/**
 * Simulador local de pagamentos, SOMENTE para desenvolvimento e testes.
 * Nunca é ativado com NODE_ENV=production. Não cobra nada e não fala com
 * nenhum provedor: serve para exercitar o fluxo completo (pedido → webhook
 * assinado → matrícula) antes de existirem credenciais de sandbox.
 */
export class SimulatorProvider implements PaymentProvider {
  readonly name = "simulador";
  readonly label = "Simulador local (desenvolvimento)";
  readonly testMode = true;

  static secret() {
    const raw = process.env.APP_ENCRYPTION_KEY;
    if (!raw) throw new Error("APP_ENCRYPTION_KEY não configurada.");
    return createHmac("sha256", Buffer.from(raw, "base64")).update("payment-simulator-v1").digest("hex");
  }

  static sign(body: string) {
    return createHmac("sha256", SimulatorProvider.secret()).update(body).digest("hex");
  }

  async createCheckout(i: CheckoutInput) {
    return { ref: `sim-${i.orderId}`, url: `/checkout/simulador/${i.orderId}` };
  }

  async fetchPayment(): Promise<ProviderPayment> {
    throw new Error("O simulador envia o pagamento completo no webhook.");
  }

  async parseWebhook(req: { headers: Headers; body: string }): Promise<WebhookParse> {
    const sig = req.headers.get("x-sim-signature") ?? "";
    if (!sig || !safeEqual(SimulatorProvider.sign(req.body), sig)) return { ok: false, reason: "Assinatura inválida." };
    const raw = JSON.parse(req.body) as { kind?: string; eventId: string; subscription?: ProviderSubscription; charge?: Omit<ProviderSubscriptionCharge, "chargedAt"> & { chargedAt: string } };
    if (raw.kind === "subscription" && raw.subscription) return { ok: true, eventKey: raw.eventId, subscription: raw.subscription };
    if (raw.kind === "subscription_charge" && raw.charge) return { ok: true, eventKey: raw.eventId, subscriptionCharge: { ...raw.charge, chargedAt: new Date(raw.charge.chargedAt) } };
    const b = JSON.parse(req.body) as { eventId: string; paymentId: string; orderId: string; status: PaymentStatusCode; method: string; amountCents: number; feeCents?: number };
    return {
      ok: true, eventKey: b.eventId,
      payment: { providerPaymentId: b.paymentId, orderId: b.orderId, status: b.status, statusDetail: "simulado", method: b.method, amountCents: b.amountCents, feeCents: b.feeCents ?? 0 },
    };
  }

  async refund() { /* nada a fazer: o webhook de estorno é gerado pela própria plataforma */ }

  async createSubscription(i: SubscriptionInput) {
    return { ref: `simsub-${i.subscriptionId}`, url: `/checkout/simulador/assinatura/${i.subscriptionId}` };
  }

  async fetchSubscription(): Promise<ProviderSubscription> {
    throw new Error("O simulador envia a assinatura completa no webhook.");
  }

  async fetchSubscriptionCharge(): Promise<ProviderSubscriptionCharge> {
    throw new Error("O simulador envia a cobrança completa no webhook.");
  }

  async cancelSubscription() { /* nada a fazer no simulador */ }
}
