import type { AiProvider, CompleteInput, CompleteResult } from "./types";
import { AiRefusalError } from "./types";

type Call = { id: string; type: "function"; function: { name: string; arguments: string } };
type Message = { role: "system" | "user" | "assistant" | "tool"; content: string | null; tool_calls?: Call[]; tool_call_id?: string };
type Reply = { model: string; choices: { finish_reason: string; message: { content: string | null; refusal?: string | null; tool_calls?: Call[] } }[]; usage: { prompt_tokens: number; completion_tokens: number } };

/** Chave exclusiva do servidor; nenhuma resposta é simulada. */
export class OpenAIProvider implements AiProvider {
  readonly name = "openai";
  readonly testMode = false;
  constructor(private readonly apiKey: string, readonly model: string) {}

  async complete(input: CompleteInput): Promise<CompleteResult> {
    const messages: Message[] = [{ role: "system", content: input.system }, ...input.messages];
    const tools = input.runTool ? input.tools?.map(t => ({
      type: "function", function: { name: t.name, description: t.description, parameters: t.inputSchema, strict: true }
    })) : undefined;
    let inputTokens = 0, outputTokens = 0;
    for (let round = 0; round <= 6; round++) {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: "Bearer " + this.apiKey, "Content-Type": "application/json" },
        signal: AbortSignal.timeout(240_000),
        cache: "no-store",
        body: JSON.stringify({
          model: this.model, messages, store: false,
          max_completion_tokens: input.maxTokens,
          reasoning_effort: input.effort ?? "low",
          ...(tools?.length ? { tools, parallel_tool_calls: false } : {}),
          ...(input.jsonSchema ? { response_format: { type: "json_schema", json_schema: { name: "nexo_result", strict: true, schema: input.jsonSchema } } } : {})
        })
      });
      if (!res.ok) throw new Error("OpenAI: falha na API (HTTP " + res.status + "). Confira modelo, créditos e configuração.");
      const data = await res.json() as Reply;
      if (!data.usage || !data.choices?.[0]) throw new Error("Resposta inválida da OpenAI.");
      inputTokens += data.usage.prompt_tokens;
      outputTokens += data.usage.completion_tokens;
      const choice = data.choices[0], msg = choice.message;
      if (msg.refusal || choice.finish_reason === "content_filter") throw new AiRefusalError("A IA não pôde responder. Reformule ou procure o professor.");
      if (choice.finish_reason === "tool_calls" && msg.tool_calls?.length) {
        if (!input.runTool || round === 6) throw new Error("Limite de consultas da IA atingido.");
        messages.push({ role: "assistant", content: msg.content ?? null, tool_calls: msg.tool_calls });
        for (const call of msg.tool_calls) {
          let result: string;
          try {
            if (call.type !== "function" || !input.tools?.some(t => t.name === call.function.name)) throw new Error("Consulta não permitida.");
            result = JSON.stringify(await input.runTool(call.function.name, JSON.parse(call.function.arguments))) ?? "null";
          } catch { result = JSON.stringify({ error: "Falha na consulta autorizada." }); }
          messages.push({ role: "tool", tool_call_id: call.id, content: result });
        }
        continue;
      }
      if (choice.finish_reason !== "stop" && choice.finish_reason !== "length") throw new Error("Resposta da IA não concluída.");
      return { text: (msg.content ?? "").trim(), inputTokens, outputTokens, model: data.model, provider: this.name, truncated: choice.finish_reason === "length", testMode: false };
    }
    throw new Error("Limite de consultas da IA atingido.");
  }
}
