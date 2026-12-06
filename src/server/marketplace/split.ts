/**
 * Cálculo da divisão de um item vendido. Função pura: recebe valores em centavos
 * e percentuais em pontos-base (10000 = 100%) e devolve os lançamentos.
 * A soma dos lançamentos é sempre igual ao valor do item menos as tarifas do provedor.
 */
export type FeePolicyCode = "PROPORTIONAL" | "PLATFORM" | "SELLER";
export type SplitEntry = { role: "SELLER" | "COPRODUCER" | "AFFILIATE" | "PLATFORM"; partnerId: string | null; shareBp: number; amountCents: number; feeCents: number };

export type SplitInput = {
  baseCents: number;            // valor do item após desconto
  feeCents: number;             // tarifas do provedor atribuídas ao item
  policy: FeePolicyCode;
  platformShareBp: number;      // regra padrão da empresa
  seller: { partnerId: string; shareBp: number | null } | null; // shareBp sobrescreve a parte do vendedor
  coproducers: { partnerId: string; shareBp: number }[];        // percentuais da parte do vendedor
  affiliate: { partnerId: string; shareBp: number } | null;
};

const pct = (v: number, bp: number) => Math.floor((v * bp) / 10000);

export function splitItem(i: SplitInput): SplitEntry[] {
  const fee = Math.min(Math.max(0, i.feeCents), i.baseCents);
  const base = i.policy === "PROPORTIONAL" ? i.baseCents - fee : i.baseCents;
  const affBp = i.affiliate ? Math.min(i.affiliate.shareBp, 10000) : 0;
  const sellerBp = i.seller ? Math.max(0, Math.min(i.seller.shareBp ?? 10000 - i.platformShareBp - affBp, 10000 - affBp)) : 0;
  const aff = pct(base, affBp);
  let seller = pct(base, sellerBp);
  let platform = base - aff - seller;
  let sellerFee = 0, platformFee = 0, affFee = 0;

  if (i.policy === "PROPORTIONAL" && fee > 0) {
    // tarifas repartidas na mesma proporção (só para informação no extrato)
    affFee = Math.floor((fee * aff) / Math.max(1, base)); sellerFee = Math.floor((fee * seller) / Math.max(1, base)); platformFee = fee - affFee - sellerFee;
  } else if (i.policy === "SELLER" && i.seller) {
    const s = Math.min(fee, seller); seller -= s; sellerFee = s; platform -= fee - s; platformFee = fee - s;
  } else {
    platform -= fee; platformFee = fee;
  }

  const out: SplitEntry[] = [];
  if (i.seller) {
    const totalCo = i.coproducers.reduce((s, c) => s + c.shareBp, 0);
    if (totalCo > 10000) throw new Error("Coprodutores somam mais de 100% da parte do vendedor.");
    let rest = seller;
    for (const c of i.coproducers) {
      const v = pct(seller, c.shareBp);
      rest -= v;
      out.push({ role: "COPRODUCER", partnerId: c.partnerId, shareBp: c.shareBp, amountCents: v, feeCents: 0 });
    }
    out.unshift({ role: "SELLER", partnerId: i.seller.partnerId, shareBp: sellerBp, amountCents: rest, feeCents: sellerFee });
  }
  if (i.affiliate) out.push({ role: "AFFILIATE", partnerId: i.affiliate.partnerId, shareBp: affBp, amountCents: aff, feeCents: affFee });
  out.push({ role: "PLATFORM", partnerId: null, shareBp: 10000 - sellerBp - affBp, amountCents: platform, feeCents: platformFee });
  return out;
}
