/** Camada de IA: o restante do sistema fala só com esta interface. */

export type AiEffort = "low" | "medium" | "high";

export type AiTurn = { role: "user" | "assistant"; content: string };

export type AiTool = {
  name: string;
  description: string;
  /** JSON Schema do objeto de entrada (sem propriedades extras). */
  inputSchema: Record<string, unknown>;
};

export type CompleteInput = {
  system: string;
  messages: AiTurn[];
  maxTokens: number;
  effort?: AiEffort;
  /** Força a saída em JSON neste esquema (structured outputs). */
  jsonSchema?: Record<string, unknown>;
  /** Ferramentas somente leitura que o modelo pode chamar. */
  tools?: AiTool[];
  runTool?: (name: string, input: unknown) => Promise<unknown>;
  /** Libera a pesquisa na internet feita pelo próprio provedor, até este número de buscas por resposta. */
  webSearch?: { maxUses: number };
  /** Resposta usada no modo de teste (sem IA): montada pelo chamador a partir dos dados reais. */
  testResponse: () => string | Promise<string>;
};

/** Página da internet em que a resposta se apoiou. */
export type WebSource = { title: string; url: string };

export type CompleteResult = {
  text: string;
  inputTokens: number;
  outputTokens: number;
  model: string;
  provider: string;
  truncated: boolean;
  testMode: boolean;
  /** Buscas na internet feitas nesta resposta (ausente = o provedor não pesquisou). */
  webSearches?: number;
  webSources?: WebSource[];
};

export interface AiProvider {
  readonly name: string;
  readonly model: string;
  readonly testMode: boolean;
  complete(input: CompleteInput): Promise<CompleteResult>;
}

export class AiConfigError extends Error {}
export class AiRefusalError extends Error {}
