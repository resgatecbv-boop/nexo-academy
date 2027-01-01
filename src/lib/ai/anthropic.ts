import Anthropic from "@anthropic-ai/sdk";
import type { AiProvider, CompleteInput, CompleteResult, WebSource } from "./types";
import { AiRefusalError } from "./types";

type BetaMessageParam = Anthropic.Beta.Messages.BetaMessageParam;
type BetaToolUnion = Anthropic.Beta.Messages.BetaToolUnion;
type BetaContentBlockParam = Anthropic.Beta.Messages.BetaContentBlockParam;
type BetaToolResultBlockParam = Anthropic.Beta.Messages.BetaToolResultBlockParam;

const MAX_TOOL_ROUNDS = 6;

type BetaContentBlock = Anthropic.Beta.Messages.BetaContentBlock;

/**
 * Resposta final de um turno com pesquisa na internet: só o texto escrito depois da última busca
 * (antes dela o modelo apenas narra o que vai procurar). As citações dividem uma frase em vários
 * blocos, por isso eles são unidos sem quebra de linha.
 */
function webAnswer(blocks: BetaContentBlock[]): { text: string; sources: WebSource[] } {
  let text = "";
  const cited = new Map<string, WebSource>();
  const found = new Map<string, WebSource>();
  for (const b of blocks) {
    if (b.type === "text") {
      text += b.text;
      for (const c of b.citations ?? []) if (c.type === "web_search_result_location") cited.set(c.url, { url: c.url, title: c.title || c.url });
    } else if (b.type !== "thinking" && b.type !== "redacted_thinking") {
      text = "";
      cited.clear();
      if (b.type === "web_search_tool_result" && Array.isArray(b.content)) for (const r of b.content) found.set(r.url, { url: r.url, title: r.title || r.url });
    }
  }
  return { text: text.trim(), sources: [...(cited.size ? cited : found).values()].slice(0, 12) };
}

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
    const tools: BetaToolUnion[] = (input.tools ?? []).map((t) => ({
      name: t.name,
      description: t.description,
      strict: true,
      input_schema: t.inputSchema as Anthropic.Beta.Messages.BetaTool.InputSchema,
    }));
    if (input.webSearch) {
      tools.push({ type: "web_search_20260318", name: "web_search", max_uses: input.webSearch.maxUses, user_location: { type: "approximate", country: "BR", timezone: "America/Sao_Paulo" } });
    }
    const turn: BetaContentBlock[] = []; // todos os blocos do turno, inclusive os de respostas pausadas
    let container: string | undefined;
    let webSearches = 0;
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
          ...(tools.length ? { tools } : {}),
          ...(container ? { container } : {}),
          output_config: {
            effort: input.effort ?? "medium",
            ...(input.jsonSchema ? { format: { type: "json_schema" as const, schema: input.jsonSchema } } : {}),
          },
        })
        .finalMessage();

      inputTokens += res.usage.input_tokens + (res.usage.cache_read_input_tokens ?? 0) + (res.usage.cache_creation_input_tokens ?? 0);
      outputTokens += res.usage.output_tokens;
      webSearches += res.usage.server_tool_use?.web_search_requests ?? 0;
      container = res.container?.id ?? container;
      turn.push(...res.content);

      if (res.stop_reason === "refusal") {
        throw new AiRefusalError("A IA não pôde responder a esta solicitação. Reformule a pergunta ou procure o professor.");
      }

      // Pesquisa longa: o provedor pausa o turno e continua quando a resposta é devolvida sem mudanças.
      if (res.stop_reason === "pause_turn") {
        messages.push({ role: "assistant", content: res.content as unknown as BetaContentBlockParam[] });
        continue;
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

      const web = input.webSearch ? webAnswer(turn) : null;
      const text = web ? web.text : res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n").trim();
      return {
        text,
        inputTokens,
        outputTokens,
        model: res.model,
        provider: this.name,
        truncated: res.stop_reason === "max_tokens",
        testMode: false,
        ...(web ? { webSearches, webSources: web.sources } : {}),
      };
    }
    throw new Error("A IA excedeu o número de consultas permitidas nesta resposta.");
  }
}
