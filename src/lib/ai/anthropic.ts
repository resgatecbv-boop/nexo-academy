import Anthropic from "@anthropic-ai/sdk";
import type { AiProvider, CompleteInput, CompleteResult } from "./types";
import { AiRefusalError } from "./types";

type BetaMessageParam = Anthropic.Beta.Messages.BetaMessageParam;
type BetaToolUnion = Anthropic.Beta.Messages.BetaToolUnion;
type BetaContentBlockParam = Anthropic.Beta.Messages.BetaContentBlockParam;
type BetaToolResultBlockParam = Anthropic.Beta.Messages.BetaToolResultBlockParam;

const MAX_TOOL_ROUNDS = 6;

/**
 * Claude (Anthropic) chamado somente no servidor. A chave fica em ANTHROPIC_API_KEY.
 * Usa o fallback do próprio provedor quando o modelo recusa uma solicitação.
 */
export class AnthropicProvider implements AiProvider {
  readonly name = "anthropic";
  readonly testMode = false;
  private client: Anthropic;

  constructor(apiKey: string, readonly model: string) {
    this.client = new Anthropic({ apiKey, timeout: 240_000, maxRetries: 2 });
  }

  async complete(input: CompleteInput): Promise<CompleteResult> {
    const messages: BetaMessageParam[] = input.messages.map((m) => ({ role: m.role, content: m.content }));
    const tools: BetaToolUnion[] | undefined = input.tools?.map((t) => ({
      name: t.name,
      description: t.description,
      strict: true,
      input_schema: t.inputSchema as Anthropic.Beta.Messages.BetaTool.InputSchema,
    }));
    let inputTokens = 0;
    let outputTokens = 0;

    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
      const res = await this.client.beta.messages
        .stream({
          model: this.model,
          max_tokens: input.maxTokens,
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          system: input.system,
          messages,
          ...(tools?.length ? { tools } : {}),
          output_config: {
            effort: input.effort ?? "medium",
            ...(input.jsonSchema ? { format: { type: "json_schema" as const, schema: input.jsonSchema } } : {}),
          },
        })
        .finalMessage();

      inputTokens += res.usage.input_tokens + (res.usage.cache_read_input_tokens ?? 0) + (res.usage.cache_creation_input_tokens ?? 0);
      outputTokens += res.usage.output_tokens;

      if (res.stop_reason === "refusal") {
        throw new AiRefusalError("A IA não pôde responder a esta solicitação. Reformule a pergunta ou procure o professor.");
      }

      if (res.stop_reason === "tool_use" && input.runTool) {
        messages.push({ role: "assistant", content: res.content as unknown as BetaContentBlockParam[] });
        const results: BetaToolResultBlockParam[] = [];
        for (const block of res.content) {
          if (block.type !== "tool_use") continue;
          try {
            const out = await input.runTool(block.name, block.input);
            results.push({ type: "tool_result", tool_use_id: block.id, content: JSON.stringify(out) });
          } catch (e) {
            results.push({ type: "tool_result", tool_use_id: block.id, is_error: true, content: e instanceof Error ? e.message : "Falha na consulta." });
          }
        }
        messages.push({ role: "user", content: results });
        continue;
      }

      const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n").trim();
      return {
        text,
        inputTokens,
        outputTokens,
        model: res.model,
        provider: this.name,
        truncated: res.stop_reason === "max_tokens",
        testMode: false,
      };
    }
    throw new Error("A IA excedeu o número de consultas permitidas nesta resposta.");
  }
}
