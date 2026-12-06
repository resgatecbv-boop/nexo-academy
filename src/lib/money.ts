/** Reparte um valor entre itens na proporção dos preços (centavos exatos, sem sobra). */
export function allocateDiscount(prices: number[], discount: number) {
  const total = prices.reduce((s, p) => s + p, 0);
  if (!total || !discount) return prices.map(() => 0);
  const out = prices.map((p) => Math.floor((p * discount) / total));
  let rest = discount - out.reduce((s, v) => s + v, 0);
  for (let i = 0; rest > 0 && i < out.length; i = (i + 1) % out.length) {
    if (out[i] < prices[i]) { out[i]++; rest--; }
  }
  return out;
}
