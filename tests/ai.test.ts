import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as courses from "@/server/courses";
import * as content from "@/server/content";
import * as learning from "@/server/learning";
import * as A from "@/server/assessments";
import * as K from "@/server/ai/knowledge";
import * as T from "@/server/ai/tutor";
import * as G from "@/server/ai/governance";
import * as W from "@/server/ai/authoring";
import * as ADM from "@/server/ai/admin-assistant";
import { AnthropicProvider } from "@/lib/ai/anthropic";
import { getAiProvider } from "@/lib/ai";
import { makeCompany, makeUser, uid } from "./helpers";
import type { AuthContext } from "@/lib/rbac/context";

beforeEach(() => { process.env.AI_PROVIDER = "teste"; });
afterEach(() => { delete process.env.AI_PROVIDER; });

const TEXTO1 = "Os extintores de água pressurizada são indicados para incêndios de classe A, que envolvem materiais sólidos como papel, madeira e tecido. Nunca use água em equipamentos elétricos energizados.";
const TEXTO2 = "O plano de abandono define rotas de fuga, pontos de encontro e responsáveis pela contagem das pessoas durante a evacuação da edificação.";

/** Curso publicado com duas aulas; a segunda só é liberada no futuro. */
async function setup() {
  const co = await makeCompany();
  const { ctx: prof } = await makeUser({ companyId: co.id, roleKey: "teacher" });
  const { ctx: aluno } = await makeUser({ companyId: co.id });
  const c = (await courses.createCourse(prof, { title: `Brigada ${uid()}`, code: `B-${uid().toUpperCase()}`, modality: "ONLINE", level: "INICIANTE", workloadHours: "4", description: "Formação de brigadistas." }))!;
  const mod = await db.module.findFirstOrThrow({ where: { courseId: c.id } });
  const l1 = await content.addLesson(prof, mod.id, "Extintores");
  const i1 = await content.addItem(prof, l1.id, { type: "TEXT", body: TEXTO1 });
  const l2 = await content.addLesson(prof, mod.id, "Abandono de área");
  await content.addItem(prof, l2.id, { type: "TEXT", body: TEXTO2 });
  await db.lesson.update({ where: { id: l2.id }, data: { releaseType: "DATE", releaseAt: new Date(Date.now() + 10 * 86_400_000) } });
  await courses.setCourseStatus(prof, c.id, "PUBLISHED");
  await learning.selfEnroll(aluno, c.id);
  return { co, prof, aluno, course: c, l1, l2, i1 };
}

describe("base de conhecimento", () => {
  it("indexa o material, busca em português e respeita a liberação das aulas", async () => {
    const s = await setup();
    const n = await K.reindexCourse(s.course.id);
    expect(n).toBeGreaterThanOrEqual(3);
    // "extintor" casa "extintores" (radical em português)
    const hits = await K.searchKnowledge(s.course.id, "Qual extintor uso em papel?", null);
    expect(hits[0].lessonId).toBe(s.l1.id);
    const access = await K.allowedLessonsFor(s.aluno, s.course.id);
    expect(access.lessonIds).toContain(s.l1.id);
    expect(access.lessonIds).not.toContain(s.l2.id);
    expect(await K.searchKnowledge(s.course.id, "rotas de fuga evacuação", access.lessonIds)).toHaveLength(0);
    expect((await K.searchKnowledge(s.course.id, "rotas de fuga evacuação", null))[0].lessonId).toBe(s.l2.id);
  });

  it("reindexa cursos alterados", async () => {
    const s = await setup();
    await K.reindexCourse(s.course.id);
    await content.updateItem(s.prof, s.i1.id, { body: "Texto novo sobre mangueiras e hidrantes.", required: "on" });
    expect(await K.reindexStaleCourses(100)).toBeGreaterThanOrEqual(1);
    expect((await K.searchKnowledge(s.course.id, "hidrantes", null))).toHaveLength(1);
  });
});

describe("tutor", () => {
  it("responde com fontes, guarda a conversa e protege o acesso", async () => {
    const s = await setup();
    await K.reindexCourse(s.course.id);
    const r = await T.askTutor(s.aluno, { courseId: s.course.id, message: "Posso usar água em equipamento elétrico?" });
    expect(r.testMode).toBe(true);
    expect(r.sources.some((x) => x.lessonId === s.l1.id)).toBe(true);
    expect(r.answer).toContain("Modo de teste");
    const again = await T.askTutor(s.aluno, { courseId: s.course.id, conversationId: r.conversationId, action: "resumo", lessonId: s.l1.id });
    expect(again.conversationId).toBe(r.conversationId);
    const conv = await T.getConversation(s.aluno, r.conversationId);
    expect(conv.messages).toHaveLength(4);
    expect(await db.aiUsage.count({ where: { userId: s.aluno.userId } })).toBe(2);

    // aula futura e conversa alheia
    await expect(T.askTutor(s.aluno, { courseId: s.course.id, lessonId: s.l2.id, message: "resuma" })).rejects.toThrow(/não está liberada/);
    const { ctx: outro } = await makeUser({ companyId: s.co.id });
    await expect(T.getConversation(outro, r.conversationId)).rejects.toThrow(/não encontrada/);
    await expect(T.askTutor(outro, { courseId: s.course.id, message: "Oi tutor" })).rejects.toThrow(/matriculado/);
    await expect(T.askTutor(outro, { courseId: s.course.id, conversationId: r.conversationId, message: "Oi" })).rejects.toThrow();
  });

  it("fica indisponível durante prova em andamento", async () => {
    const s = await setup();
    const q = await A.createQuestion(s.prof, s.course.id, { type: "TRUE_FALSE", statement: "Água serve para classe A?", tfAnswer: "true" });
    const exam = await A.createExam(s.prof, s.course.id, { title: "Prova", kind: "FINAL", maxAttempts: "2", minProgressPercent: "0", timeLimitMinutes: "10" });
    await A.setExamQuestions(s.prof, exam.id, [{ questionId: q.id, points: 1 }]);
    await A.setExamStatus(s.prof, exam.id, "PUBLISHED");
    await A.startAttempt(s.aluno, exam.id);
    await expect(T.askTutor(s.aluno, { courseId: s.course.id, message: "Qual a resposta da prova?" })).rejects.toThrow(/prova em andamento/);
  });
});

describe("governança", () => {
  it("respeita desativação, limites e ausência de provedor", async () => {
    const s = await setup();
    await db.aiSettings.create({ data: { companyId: s.co.id, tutorEnabled: false } });
    await expect(T.askTutor(s.aluno, { courseId: s.course.id, message: "Olá" })).rejects.toThrow(/desativado/);
    await db.aiSettings.update({ where: { companyId: s.co.id }, data: { tutorEnabled: true, monthlyTokenLimit: 10 } });
    await db.aiUsage.create({ data: { companyId: s.co.id, agent: "TUTOR", provider: "teste", model: "x", inputTokens: 8, outputTokens: 5 } });
    await expect(T.askTutor(s.aluno, { courseId: s.course.id, message: "Olá" })).rejects.toThrow(/limite mensal/);
    await db.aiSettings.update({ where: { companyId: s.co.id }, data: { monthlyTokenLimit: 1_000_000, userDailyMessages: 1 } });
    await T.askTutor(s.aluno, { courseId: s.course.id, message: "Olá" });
    await expect(T.askTutor(s.aluno, { courseId: s.course.id, message: "Olá de novo" })).rejects.toThrow(/limite diário/);
    delete process.env.AI_PROVIDER;
    await expect(T.askTutor(s.prof, { courseId: s.course.id, message: "Olá" })).rejects.toThrow(/não foi configurada/);
  });

  it("modo de teste é bloqueado em produção e só quem tem permissão configura", async () => {
    const env = process.env as Record<string, string | undefined>;
    const prev = env.NODE_ENV;
    env.NODE_ENV = "production";
    try { expect(() => getAiProvider()).toThrow(/produção/); } finally { env.NODE_ENV = prev; }
    const s = await setup();
    const fd = new FormData();
    fd.set("enabled", "on"); fd.set("monthlyTokenLimit", "5000"); fd.set("userDailyMessages", "10");
    await expect(G.saveAiSettings(s.prof, fd)).rejects.toThrow();
    const { ctx: admin } = await makeUser({ companyId: s.co.id, roleKey: "company_admin" });
    await G.saveAiSettings(admin, fd);
    const st = await G.getAiSettings(s.co.id);
    expect(st.tutorEnabled).toBe(false);
    expect(st.monthlyTokenLimit).toBe(5000);
    expect((await G.usageReport(admin)).total.tokens).toBe(0);
  });
});

describe("criação com IA (sempre com revisão humana)", () => {
  it("proposta de curso vira curso em rascunho só quando o professor aplica", async () => {
    const s = await setup();
    const d = await W.generateCourseDraft(s.prof, { topic: "Primeiros socorros", workloadHours: "6", modules: "3", level: "INICIANTE" });
    expect(d.status).toBe("PENDING_REVIEW");
    const { ctx: outroProf } = await makeUser({ companyId: s.co.id, roleKey: "teacher" });
    await expect(W.getCourseDraft(outroProf, d.id)).rejects.toThrow(/outro professor/);
    await expect(W.generateCourseDraft(s.aluno, { topic: "Algo", workloadHours: "2" })).rejects.toThrow();
    const c = await W.applyCourseDraft(s.prof, d.id, { code: `PS-${uid().toUpperCase().slice(0, 4)}`, payload: null });
    expect(c.status).toBe("DRAFT");
    const mods = await db.module.findMany({ where: { courseId: c.id }, include: { lessons: { include: { items: true } } } });
    expect(mods).toHaveLength(3);
    expect(mods[0].lessons[0].items[0].type).toBe("TEXT");
    await expect(W.applyCourseDraft(s.prof, d.id, { code: "OUTRO-1", payload: null })).rejects.toThrow(/já foi utilizado/);
  });

  it("questões geradas do material entram no banco só depois de aprovadas", async () => {
    const s = await setup();
    await expect(W.generateQuestionsDraft(s.prof, s.course.id, { quantity: "2" })).rejects.toThrow(/material indexado/);
    await K.reindexCourse(s.course.id);
    const d = await W.generateQuestionsDraft(s.prof, s.course.id, { quantity: "2", type: "TRUE_FALSE" });
    const draft = await W.getQuestionsDraft(s.prof, d.id);
    expect(draft.questions.length).toBeGreaterThan(0);
    expect(await db.question.count({ where: { courseId: s.course.id } })).toBe(0);
    const { ctx: outroProf } = await makeUser({ companyId: s.co.id, roleKey: "teacher" });
    await expect(W.applyQuestionsDraft(outroProf, d.id, [0])).rejects.toThrow();
    const r = await W.applyQuestionsDraft(s.prof, d.id, [0]);
    expect(r.count).toBe(1);
    const saved = await db.question.findMany({ where: { courseId: s.course.id }, include: { options: true } });
    expect(saved).toHaveLength(1);
    expect(saved[0].tags).toContain("gerada-por-ia");
    expect(saved[0].options.filter((o) => o.correct)).toHaveLength(1);
  });

  it("descarta questões incoerentes", () => {
    const base = { statement: "Enunciado", explanation: "", difficulty: 2, tags: [], source: "" };
    expect(W.validQuestion({ ...base, type: "SINGLE", options: [{ text: "a", correct: true }, { text: "b", correct: true }] })).toBe(false);
    expect(W.validQuestion({ ...base, type: "TRUE_FALSE", options: [{ text: "Verdadeiro", correct: true }, { text: "Falso", correct: false }] })).toBe(true);
    expect(W.validQuestion({ ...base, type: "MULTIPLE", options: [{ text: "a", correct: true }, { text: "b", correct: false }, { text: "c", correct: false }] })).toBe(false);
  });
});

describe("assistente administrativo", () => {
  it("consulta somente o que o cargo permite", async () => {
    const s = await setup();
    await expect(ADM.askAdmin(s.aluno, { message: "Quantos alunos?" })).rejects.toThrow();
    const { ctx: fin } = await makeUser({ companyId: s.co.id, roleKey: "finance_manager" });
    const caps = ADM.adminCapabilities(fin);
    expect(caps).toContain("Resumo de vendas");
    expect(caps).toContain("Funil comercial CRM");
    expect(caps).toContain("Automações comerciais");
    expect(caps).not.toContain("Desempenho dos cursos");
    expect(caps).not.toContain("Certificados vencendo");
    const r = await ADM.askAdmin(fin, { message: "Como estão as vendas?" });
    expect(r.answer).toContain("faturamento30dias: R$");
    const crm = await ADM.askAdmin(fin,{message:"Analise o funil CRM"});
    expect(crm.sources.map(x=>x.title)).toContain("Funil comercial CRM");
    await expect(T.getConversation({...fin,companyId:"outra-empresa"},r.conversationId)).rejects.toThrow(/não encontrada/);
    const { ctx: dir } = await makeUser({ companyId: s.co.id, roleKey: "education_director" });
    const r2 = await ADM.askAdmin(dir, { message: "Quais certificados vencem?" });
    expect(r2.sources.map((x) => x.title)).toContain("Certificados vencendo");
  });
});

describe("provedor Anthropic (servidor simulado local)", () => {
  it("envia fallback e esquema, executa ferramentas e devolve o texto final", async () => {
    const bodies: Record<string, unknown>[] = [];
    const headers: http.IncomingHttpHeaders[] = [];
    const server = http.createServer((req, res) => {
      let raw = "";
      req.on("data", (c) => (raw += c));
      req.on("end", () => {
        bodies.push(JSON.parse(raw));
        headers.push(req.headers);
        const first = bodies.length === 1;
        const content = first
          ? [{ type: "tool_use", id: "tu_1", name: "indicadores_gerais", input: {} }]
          : [{ type: "text", text: "Há 3 matrículas ativas." }];
        const msg = { id: `msg_${bodies.length}`, type: "message", role: "assistant", model: "claude-opus-5-5", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 100, output_tokens: 0 } };
        const ev = (name: string, data: unknown) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;
        let out = ev("message_start", { type: "message_start", message: msg });
        content.forEach((b, i) => {
          if (b.type === "text") {
            out += ev("content_block_start", { type: "content_block_start", index: i, content_block: { type: "text", text: "" } });
            out += ev("content_block_delta", { type: "content_block_delta", index: i, delta: { type: "text_delta", text: (b as { text: string }).text } });
          } else {
            out += ev("content_block_start", { type: "content_block_start", index: i, content_block: { ...b, input: {} } });
            out += ev("content_block_delta", { type: "content_block_delta", index: i, delta: { type: "input_json_delta", partial_json: "{}" } });
          }
          out += ev("content_block_stop", { type: "content_block_stop", index: i });
        });
        out += ev("message_delta", { type: "message_delta", delta: { stop_reason: first ? "tool_use" : "end_turn", stop_sequence: null }, usage: { output_tokens: 20 } });
        out += ev("message_stop", { type: "message_stop" });
        res.writeHead(200, { "content-type": "text/event-stream" });
        res.end(out);
      });
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const prevBase = process.env.ANTHROPIC_BASE_URL;
    process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      const p = new AnthropicProvider("chave-de-teste", "claude-opus-5-5");
      const calls: string[] = [];
      const r = await p.complete({
        system: "sistema", messages: [{ role: "user", content: "Quantas matrículas?" }], maxTokens: 1000,
        tools: [{ name: "indicadores_gerais", description: "x", inputSchema: { type: "object", properties: {}, required: [], additionalProperties: false } }],
        runTool: async (name) => { calls.push(name); return { matriculas: 3 }; },
        testResponse: () => "nunca usado",
      });
      expect(calls).toEqual(["indicadores_gerais"]);
      expect(r.text).toBe("Há 3 matrículas ativas.");
      expect(r.inputTokens).toBe(200);
      expect(r.outputTokens).toBe(40);
      expect(bodies[0].fallbacks).toBe("default");
      expect(bodies[0].model).toBe("claude-opus-5-5");
      expect(String(headers[0]["anthropic-beta"])).toContain("server-side-fallback-2026-07-01");
      expect((bodies[0].tools as { strict: boolean }[])[0].strict).toBe(true);
      const second = bodies[1].messages as { role: string; content: { type: string }[] }[];
      expect(second[2].content[0].type).toBe("tool_result");
    } finally {
      if (prevBase === undefined) delete process.env.ANTHROPIC_BASE_URL; else process.env.ANTHROPIC_BASE_URL = prevBase;
      server.close();
    }
  });
});
