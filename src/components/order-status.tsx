import { Badge } from "@/components/ui";

const MAP = {
  PENDING: ["Aguardando pagamento", "amber"], PAID: ["Pago", "green"], FAILED: ["Pagamento recusado", "red"],
  CANCELLED: ["Cancelado", "gray"], EXPIRED: ["Expirado", "gray"], REFUNDED: ["Reembolsado", "gray"],
} as const;

export function OrderStatusBadge({ status }: { status: keyof typeof MAP }) {
  const [label, tone] = MAP[status];
  return <Badge tone={tone}>{label}</Badge>;
}

export const METHOD_LABEL: Record<string, string> = { pix: "Pix", credit_card: "Cartão de crédito", debit_card: "Cartão de débito", ticket: "Boleto", account_money: "Saldo Mercado Pago", coupon: "Cupom (sem cobrança)" };

export const PAYMENT_STATUS_LABEL: Record<string, string> = { PENDING: "pendente", APPROVED: "aprovado", REJECTED: "recusado", CANCELLED: "cancelado", REFUNDED: "estornado", CHARGED_BACK: "contestado" };
