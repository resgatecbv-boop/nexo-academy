export type PaymentStatusCode = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED" | "REFUNDED" | "CHARGED_BACK";

export type CheckoutInput = {
  orderId: string;
  number: number;
  items: { id: string; title: string; unitCents: number }[];
  totalCents: number;
  buyer: { name: string; email: string };
  returnUrl: string;        // página do pedido na plataforma
  notificationUrl: string;  // webhook
  expiresAt: Date;
};

export type ProviderPayment = {
  providerPaymentId: string;
  orderId: string | null;   // external_reference
  status: PaymentStatusCode;
  statusDetail: string | null;
  method: string | null;
  amountCents: number;
  /** Tarifas cobradas pelo provedor neste pagamento, quando ele informa. */
  feeCents?: number;
};

export type WebhookParse =
  | { ok: false; reason: string }
  | { ok: true; eventKey: string; paymentId?: string; payment?: ProviderPayment; ignore?: boolean };

export interface PaymentProvider {
  readonly name: string;
  readonly label: string;
  /** true quando as credenciais são de teste/sandbox: nenhum valor real é cobrado. */
  readonly testMode: boolean;
  createCheckout(input: CheckoutInput): Promise<{ ref: string; url: string }>;
  fetchPayment(paymentId: string): Promise<ProviderPayment>;
  parseWebhook(req: { url: string; headers: Headers; body: string }): Promise<WebhookParse>;
  refund(paymentId: string, idempotencyKey: string): Promise<void>;
}

export class PaymentConfigError extends Error {}
