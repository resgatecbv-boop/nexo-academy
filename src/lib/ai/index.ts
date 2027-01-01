import { simulatorsAllowed } from "@/lib/demo";
import { AnthropicProvider } from "./anthropic";
import { TestModeProvider } from "./testmode";
import { AiConfigError, type AiProvider } from "./types";

export * from "./types";

export const DEFAULT_AI_MODEL = "claude-opus-5-5";

/**
 * Provedor de IA configurado por variáveis de ambiente.
 * - AI_PROVIDER=anthropic + ANTHROPIC_API_KEY (+ AI_MODEL, padrão claude-opus-5-5)
 * - AI_PROVIDER=teste: somente fora de produção; não chama modelo algum.
 * Sem configuração, os recursos de IA ficam indisponíveis (nenhuma resposta é inventada).
 */
export function getAiProvider(): AiProvider {
  const p = process.env.AI_PROVIDER;
  if (p === "anthropic") {
    const key = process.env.ANTHROPIC_API_KEY;
    if (!key) throw new AiConfigError("ANTHROPIC_API_KEY não configurada.");
    return new AnthropicProvider(key, process.env.AI_MODEL || DEFAULT_AI_MODEL);
  }
  if (p === "teste") {
    if (!simulatorsAllowed()) throw new AiConfigError("O modo de teste de IA não pode ser usado em produção.");
    return new TestModeProvider();
  }
  throw new AiConfigError("Nenhum provedor de IA configurado.");
}

export function aiStatus(): { available: boolean; testMode: boolean; model: string | null; reason?: string } {
  try {
    const p = getAiProvider();
    return { available: true, testMode: p.testMode, model: p.model };
  } catch (e) {
    return { available: false, testMode: false, model: null, reason: e instanceof Error ? e.message : undefined };
  }
}

/** Preço público por milhão de tokens (US$), usado só para estimativa de custo. */
const PRICES: Record<string, { in: number; out: number }> = {
  "claude-opus-5-5": { in: 4, out: 20 },
  "claude-sonnet-5-5": { in: 2, out: 10 },
  "claude-haiku-5-5": { in: 0.1, out: 0.5 },
  "claude-fable-5-2": { in: 8, out: 40 },
};

/** Preço público de cada busca na internet, em micro-dólares (US$ 10 por mil buscas). */
export const WEB_SEARCH_MICROS = 10_000;

/** Custo estimado em micro-dólares; 0 quando o modelo não está na tabela. */
export function estimateCostMicros(model: string, inputTokens: number, outputTokens: number) {
  const p = PRICES[model];
  if (!p) return 0;
  return Math.round(inputTokens * p.in + outputTokens * p.out);
}
