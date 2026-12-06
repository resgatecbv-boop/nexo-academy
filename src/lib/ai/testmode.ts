import type { AiProvider, CompleteInput, CompleteResult } from "./types";

/**
 * Modo de teste (somente desenvolvimento): não chama nenhum modelo de IA.
 * Devolve uma resposta montada pelo próprio sistema a partir dos dados reais
 * (trechos encontrados, modelos fixos), sempre identificada como teste.
 */
export class TestModeProvider implements AiProvider {
  readonly name = "teste";
  readonly model = "modo-de-teste";
  readonly testMode = true;

  async complete(input: CompleteInput): Promise<CompleteResult> {
    const text = await input.testResponse();
    const approx = (s: string) => Math.ceil(s.length / 4);
    return {
      text,
      inputTokens: approx(input.system) + input.messages.reduce((n, m) => n + approx(m.content), 0),
      outputTokens: approx(text),
      model: this.model,
      provider: this.name,
      truncated: false,
      testMode: true,
    };
  }
}
