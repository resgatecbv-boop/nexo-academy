import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as G from "@/server/ai/governance";
import { askTeamAgent, NO_SEARCH_NOTE, TEAM_AGENTS, teamConversation } from "@/server/ai/team";
import { makeCompany, makeUser } from "./helpers";

const ENV = ["AI_PROVIDER", "ANTHROPIC_API_KEY", "ANTHROPIC_BASE_URL", "AI_MODEL"] as const;
const before = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));
beforeEach(() => { process.env.AI_PROVIDER = "teste"; });
afterEach(() => { for (const k of ENV) { if (before[k] === undefined) delete process.env[k]; else process.env[k] = before[k]; } });

async function setup() {
  const co = await makeCompany();
  const { ctx } = await makeUser({ companyId: co.id, roleKey: "company_admin" });
  return { co, ctx };
}

type Turn = { stop: string; content: Record<string, unknown>[]; searches?: number; container?: string };

/** Servidor local que imita a API da Anthropic em streaming, uma resposta por chamada. */
async function fakeAnthropic(turns: Turn[]) {
  const bodies: Record<string, unknown>[] = [];
  const server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (d) => { raw += d; });
    req.on("end", () => {
      const t = turns[bodies.length];
      bodies.push(JSON.parse(raw));
      const ev = (type: string, d: object) => `event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`;
      let out = ev("message_start", { message: { id: "m", type: "message", role: "assistant", model: "claude-opus-5-5", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 100, output_tokens: 1 } } });
      t.content.forEach((content_block, index) => { out += ev("content_block_start", { index, content_block }) + ev("content_block_stop", { index }); });
      out += ev("message_delta", { delta: { stop_reason: t.stop, stop_sequence: null, container: t.container ? { id: t.container, expires_at: "2027-01-01T00:00:00Z" } : null }, usage: { output_tokens: 20, server_tool_use: { web_search_requests: t.searches ?? 0, web_fetch_requests: 0 } } });
      out += ev("message_stop", {});
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.end(out);
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  Object.assign(process.env, { AI_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "chave-de-teste", AI_MODEL: "claude-opus-5-5", ANTHROPIC_BASE_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}` });
  return { bodies, close: () => server.close() };
}

describe("equipe de agentes", () => {
  it("tem o espião e um especialista para cada rede, todos respondendo", async () => {
    const { ctx } = await setup();
    expect(TEAM_AGENTS.map((a) => a.slug)).toEqual(["espiao", "facebook", "instagram", "tiktok"]);
    for (const a of TEAM_AGENTS) {
      const r = await askTeamAgent(ctx, { agent: a.slug, message: "Ajude a divulgar" });
      expect(r.answer).toContain(a.name);
      expect((await teamConversation(ctx, a.agent, r.conversationId))!.messages).toHaveLength(2);
    }
    await expect(askTeamAgent(ctx, { agent: "outro", message: "oi!" })).rejects.toThrow(/não encontrado/);
  });

  it("aluno não usa, conversa é particular e a administração pode desligar", async () => {
    const { co, ctx } = await setup();
    const { ctx: aluno } = await makeUser({ companyId: co.id });
    await expect(askTeamAgent(aluno, { agent: "espiao", message: "O que vende?" })).rejects.toThrow();
    const { conversationId } = await askTeamAgent(ctx, { agent: "espiao", message: "O que vende?" });
    const { ctx: outro } = await makeUser({ companyId: co.id, roleKey: "company_admin" });
    await expect(askTeamAgent(outro, { agent: "espiao", conversationId, message: "continue" })).rejects.toThrow(/Conversa/);
    await expect(askTeamAgent(ctx, { agent: "tiktok", conversationId, message: "continue" })).rejects.toThrow(/Conversa/);
    expect(await teamConversation(outro, "MARKET_SPY", conversationId)).toBeNull();
    const form = new FormData();
    for (const [k, v] of Object.entries({ enabled: "on", tutorEnabled: "on", monthlyTokenLimit: "1000000", userDailyMessages: "60" })) form.set(k, v);
    await G.saveAiSettings(ctx, form);
    await expect(askTeamAgent(ctx, { agent: "espiao", message: "O que vende?" })).rejects.toThrow(/desativado/);
  });

  it("o espião pesquisa, retoma a pausa, cita as fontes, soma o custo e alimenta as redes sociais", async () => {
    const { co, ctx } = await setup();
    const search = { type: "server_tool_use", id: "s1", name: "web_search", input: {} };
    const result = { type: "web_search_tool_result", tool_use_id: "s1", content: ["a", "b"].map((x) => ({ type: "web_search_result", url: `https://exemplo.com/${x}`, title: `Página ${x}`, encrypted_content: "x", page_age: null })) };
    const api = await fakeAnthropic([
      { stop: "pause_turn", searches: 2, container: "ct1", content: [{ type: "text", text: "Vou pesquisar.", citations: null }, search] },
      { stop: "end_turn", searches: 1, content: [result, { type: "text", text: "O curso mais vendido é ", citations: null }, { type: "text", text: "NR-35", citations: [{ type: "web_search_result_location", url: "https://exemplo.com/a", title: "Página a", cited_text: "NR-35", encrypted_index: "x" }] }, { type: "text", text: ".", citations: null }] },
      { stop: "end_turn", content: [{ type: "text", text: "Legenda pronta", citations: null }] },
    ]);
    try {
      const r = await askTeamAgent(ctx, { agent: "espiao", message: "O que mais vende?" });
      expect(r.answer).toBe("O curso mais vendido é NR-35.");
      expect(r.sources).toEqual([{ n: 1, title: "Página a", locator: null, lessonId: null, url: "https://exemplo.com/a" }]);
      expect((api.bodies[0].tools as object[])[0]).toMatchObject({ type: "web_search_20260318", max_uses: 8 });
      expect(api.bodies[1].container).toBe("ct1");
      expect((api.bodies[1].messages as { role: string }[]).at(-1)!.role).toBe("assistant");
      const usage = await db.aiUsage.findFirstOrThrow({ where: { companyId: co.id, agent: "MARKET_SPY" } });
      expect(usage.costMicros).toBe(200 * 4 + 40 * 20 + 3 * 10_000);

      const ig = await askTeamAgent(ctx, { agent: "instagram", message: "Crie uma legenda" });
      expect(JSON.stringify(api.bodies[2].messages)).toContain("O curso mais vendido é NR-35.");
      expect(ig.sources.map((s) => s.title)).toEqual(["Relatório do agente espião"]);
    } finally { api.close(); }
  });

  it("avisa quando o espião responde sem pesquisar", async () => {
    const { ctx } = await setup();
    const api = await fakeAnthropic([{ stop: "end_turn", content: [{ type: "text", text: "Acho que NR-10.", citations: null }] }]);
    try {
      expect((await askTeamAgent(ctx, { agent: "espiao", message: "O que mais vende?" })).answer).toContain(NO_SEARCH_NOTE);
    } finally { api.close(); }
  });
});
