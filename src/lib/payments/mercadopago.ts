import { createHmac } from "node:crypto";
import { safeEqual } from "@/lib/crypto";
import type { CheckoutInput, PaymentProvider, PaymentStatusCode, ProviderPayment, ProviderSubscription, ProviderSubscriptionCharge, SubscriptionInput, WebhookParse } from "./types";

const API = "https://api.mercadopago.com";

/** Mercado Pago — Checkout Pro (página de pagamento hospedada: Pix e cartão sem dados de cartão no nosso servidor). */
export class MercadoPagoProvider implements PaymentProvider {
  readonly name = "mercadopago";
  readonly label = "Mercado Pago";
  readonly testMode: boolean;
  constructor(private token: string, private webhookSecret: string | undefined, env: string | undefined) {
    this.testMode = env !== "production" || token.startsWith("TEST-");
  }

  private async call<T>(path: string, init: RequestInit & { idem?: string } = {}): Promise<T> {
    const res = await fetch(API + path, {
      ...init,
      headers: {
        Authorization: `Bearer ${this.token}`,
        "Content-Type": "application/json",
        ...(init.idem ? { "X-Idempotency-Key": init.idem } : {}),
      },
      signal: AbortSignal.timeout(20_000),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`Mercado Pago ${res.status}: ${text.slice(0, 300)}`);
    return (text ? JSON.parse(text) : {}) as T;
  }

  async createCheckout(i: CheckoutInput) {
    const body = {
      items: i.items.map((it) => ({ id: it.id, title: it.title.slice(0, 250), quantity: 1, currency_id: "BRL", unit_price: it.unitCents / 100 })),
      payer: { name: i.buyer.name, email: i.buyer.email },
      external_reference: i.orderId,
      back_urls: { success: i.returnUrl, failure: i.returnUrl, pending: i.returnUrl },
      auto_return: "approved",
      notification_url: i.notificationUrl,
      statement_descriptor: "NEXO ACADEMY",
      expires: true,
      expiration_date_to: i.expiresAt.toISOString(),
      date_of_expiration: i.expiresAt.toISOString(),
      payment_methods: { installments: 12 },
    };
    const r = await this.call<{ id: string; init_point?: string; sandbox_init_point?: string }>("/checkout/preferences", {
      method: "POST", body: JSON.stringify(body), idem: `pref-${i.orderId}`,
    });
    const url = (this.testMode ? r.sandbox_init_point ?? r.init_point : r.init_point) ?? "";
    if (!url) throw new Error("Mercado Pago não retornou o link de pagamento.");
    return { ref: r.id, url };
  }

  async fetchPayment(id: string): Promise<ProviderPayment> {
    if (!/^\d{1,30}$/.test(id)) throw new Error("Identificador de pagamento inválido.");
    const p = await this.call<{ id: number; status: string; status_detail?: string; payment_method_id?: string; payment_type_id?: string; transaction_amount: number; external_reference?: string; fee_details?: { amount: number; fee_payer?: string }[] }>(`/v1/payments/${id}`);
    return {
      providerPaymentId: String(p.id),
      orderId: p.external_reference ?? null,
      status: mapStatus(p.status),
      statusDetail: p.status_detail ?? null,
      method: p.payment_method_id === "pix" ? "pix" : p.payment_type_id ?? p.payment_method_id ?? null,
      amountCents: Math.round(p.transaction_amount * 100),
      // Tarifas pagas pelo recebedor (fee_payer = collector), conforme o detalhamento do provedor.
      feeCents: Math.round((p.fee_details ?? []).filter((f) => !f.fee_payer || f.fee_payer === "collector").reduce((s, f) => s + f.amount, 0) * 100),
    };
  }

  /**
   * Valida a assinatura x-signature: HMAC-SHA256 (hex) do manifesto
   * "id:{data.id};request-id:{x-request-id};ts:{ts};" com a assinatura secreta do painel.
   */
  async parseWebhook(req: { url: string; headers: Headers; body: string }): Promise<WebhookParse> {
    if (!this.webhookSecret) return { ok: false, reason: "MP_WEBHOOK_SECRET não configurada." };
    const url = new URL(req.url);
    let json: { type?: string; topic?: string; action?: string; data?: { id?: string | number } } = {};
    try { json = req.body ? JSON.parse(req.body) : {}; } catch { /* corpo vazio ou inválido */ }
    const type = url.searchParams.get("type") ?? url.searchParams.get("topic") ?? json.type ?? json.topic ?? "";
    const dataId = url.searchParams.get("data.id") ?? (json.data?.id != null ? String(json.data.id) : "");
    const sig = req.headers.get("x-signature") ?? "";
    const requestId = req.headers.get("x-request-id") ?? "";
    const parts = Object.fromEntries(sig.split(",").map((kv) => kv.split("=").map((s) => s.trim()) as [string, string]));
    if (!parts.ts || !parts.v1) return { ok: false, reason: "Assinatura ausente." };
    let manifest = "";
    if (dataId) manifest += `id:${/^[a-z0-9]+$/i.test(dataId) ? dataId.toLowerCase() : dataId};`;
    if (requestId) manifest += `request-id:${requestId};`;
    manifest += `ts:${parts.ts};`;
    const expected = createHmac("sha256", this.webhookSecret).update(manifest).digest("hex");
    if (!safeEqual(expected, parts.v1)) return { ok: false, reason: "Assinatura inválida." };
    const ts = Number(parts.ts);
    const ms = ts > 1e12 ? ts : ts * 1000;
    if (Number.isFinite(ms) && Math.abs(Date.now() - ms) > 24 * 3600_000) return { ok: false, reason: "Notificação antiga demais." };
    const key = `${type}:${dataId}:${requestId || parts.ts}`;
    if (dataId && type === "subscription_preapproval") return { ok: true, eventKey: key, subscriptionRef: dataId };
    if (dataId && type === "subscription_authorized_payment") return { ok: true, eventKey: key, subscriptionChargeId: dataId };
    if (type !== "payment" || !dataId) return { ok: true, eventKey: `${type}:${dataId}:${requestId}`, ignore: true };
    return { ok: true, eventKey: `payment:${dataId}:${requestId || parts.ts}`, paymentId: dataId };
  }

  async refund(paymentId: string, idempotencyKey: string) {
    await this.call(`/v1/payments/${paymentId}/refunds`, { method: "POST", body: "{}", idem: idempotencyKey });
  }

  /** Assinatura sem plano associado (preapproval "pending"): o assinante escolhe o meio de pagamento no init_point. */
  async createSubscription(i: SubscriptionInput) {
    const body = {
      reason: i.reason.slice(0, 250),
      external_reference: i.subscriptionId,
      payer_email: i.payerEmail,
      auto_recurring: { frequency: i.months, frequency_type: "months", transaction_amount: i.amountCents / 100, currency_id: "BRL" },
      back_url: i.backUrl,
      status: "pending",
    };
    const r = await this.call<{ id: string; init_point?: string; sandbox_init_point?: string }>("/preapproval", { method: "POST", body: JSON.stringify(body), idem: `sub-${i.subscriptionId}` });
    const url = (this.testMode ? r.sandbox_init_point ?? r.init_point : r.init_point) ?? "";
    if (!r.id || !url) throw new Error("Mercado Pago não retornou o link da assinatura.");
    return { ref: r.id, url };
  }

  async fetchSubscription(ref: string): Promise<ProviderSubscription> {
    if (!/^[A-Za-z0-9-]{1,64}$/.test(ref)) throw new Error("Identificador de assinatura inválido.");
    const p = await this.call<{ id: string; status: string; external_reference?: string }>(`/preapproval/${ref}`);
    const status = p.status === "authorized" ? "ACTIVE" : p.status === "paused" ? "PAUSED" : p.status === "cancelled" ? "CANCELLED" : "PENDING";
    return { ref: p.id, subscriptionId: p.external_reference ?? null, status };
  }

  async fetchSubscriptionCharge(chargeId: string): Promise<ProviderSubscriptionCharge> {
    if (!/^\d{1,30}$/.test(chargeId)) throw new Error("Identificador de cobrança inválido.");
    const c = await this.call<{ id: number; preapproval_id: string; transaction_amount: number; debit_date?: string; date_created?: string; payment?: { id?: number; status?: string } }>(`/authorized_payments/${chargeId}`);
    return {
      chargeId: String(c.id), subscriptionRef: c.preapproval_id,
      approved: c.payment?.status === "approved",
      amountCents: Math.round(c.transaction_amount * 100),
      chargedAt: new Date(c.debit_date ?? c.date_created ?? Date.now()),
    };
  }

  async cancelSubscription(ref: string) {
    if (!/^[A-Za-z0-9-]{1,64}$/.test(ref)) throw new Error("Identificador de assinatura inválido.");
    await this.call(`/preapproval/${ref}`, { method: "PUT", body: JSON.stringify({ status: "cancelled" }) });
  }
}

function mapStatus(s: string): PaymentStatusCode {
  switch (s) {
    case "approved": return "APPROVED";
    case "rejected": return "REJECTED";
    case "cancelled": return "CANCELLED";
    case "refunded": return "REFUNDED";
    case "charged_back": return "CHARGED_BACK";
    default: return "PENDING"; // pending, in_process, authorized, in_mediation
  }
}
