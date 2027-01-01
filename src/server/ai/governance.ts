import type { AiAgent } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { AppError, invalid } from "@/lib/errors";
import { assertCan, type AuthContext } from "@/lib/rbac/context";
import { aiStatus, estimateCostMicros, getAiProvider, WEB_SEARCH_MICROS, AiConfigError, AiRefusalError, type CompleteInput, type CompleteResult } from "@/lib/ai";
import { assertLimit } from "@/server/saas/limits";

export async function getAiSettings(companyId: string) {
  return (await db.aiSettings.findUnique({ where: { companyId } }))
    ?? { companyId, enabled: true, tutorEnabled: true, authoringEnabled: true, adminEnabled: true, marketingEnabled: true, monthlyTokenLimit: 2_000_000, userDailyMessages: 60, updatedAt: new Date(0) };
}

function monthStart(now = new Date()) {
  return new Date(now.getFullYear(), now.getMonth(), 1);
}

export async function monthlyUsage(companyId: string) {
  const agg = await db.aiUsage.aggregate({
    where: { companyId, createdAt: { gte: monthStart() } },
    _sum: { inputTokens: true, outputTokens: true, costMicros: true },
    _count: true,
  });
  return {
    tokens: (agg._sum.inputTokens ?? 0) + (agg._sum.outputTokens ?? 0),
    inputTokens: agg._sum.inputTokens ?? 0,
    outputTokens: agg._sum.outputTokens ?? 0,
    costMicros: agg._sum.costMicros ?? 0,
    requests: agg._count,
  };
}

const FEATURE_FLAG: Record<AiAgent, "tutorEnabled" | "authoringEnabled" | "adminEnabled" | "marketingEnabled"> = {
  TUTOR: "tutorEnabled",
  COURSE_BUILDER: "authoringEnabled",
  QUESTION_BUILDER: "authoringEnabled",
  ADMIN: "adminEnabled",
  MARKET_SPY: "marketingEnabled",
  SOCIAL_FACEBOOK: "marketingEnabled",
  SOCIAL_INSTAGRAM: "marketingEnabled",
  SOCIAL_TIKTOK: "marketingEnabled",
};

/** Confere configuração, chave do provedor e limites antes de qualquer chamada à IA. */
export async function assertAiAllowed(ctx: AuthContext, agent: AiAgent) {
  if (!ctx.companyId) throw invalid("Selecione uma empresa.");
  const status = aiStatus();
  if (!status.available) throw new AppError("INVALID", "A inteligência artificial ainda não foi configurada nesta instalação.");
  const s = await getAiSettings(ctx.companyId);
  if (!s.enabled || !s[FEATURE_FLAG[agent]]) throw new AppError("FORBIDDEN", "Este recurso de IA está desativado pela administração.");
  const usage = await monthlyUsage(ctx.companyId);
  if (usage.tokens >= s.monthlyTokenLimit) throw new AppError("RATE_LIMITED", "O limite mensal de uso de IA da empresa foi atingido.");
  await assertLimit(ctx.companyId, "ai", 1);
  const since = new Date(Date.now() - 24 * 3600_000);
  const today = await db.aiUsage.count({ where: { userId: ctx.userId, createdAt: { gte: since } } });
  if (today >= s.userDailyMessages) throw new AppError("RATE_LIMITED", "Você atingiu o limite diário de solicitações à IA. Tente novamente amanhã.");
}

/** Chama o provedor, registra o consumo e converte erros em mensagens seguras. */
export async function runAi(ctx: AuthContext, agent: AiAgent, input: CompleteInput): Promise<CompleteResult> {
  const provider = getAiProvider();
  let res: CompleteResult;
  try {
    res = await provider.complete(input);
  } catch (e) {
    if (e instanceof AiRefusalError) throw new AppError("INVALID", e.message);
    if (e instanceof AiConfigError) throw new AppError("INVALID", "A inteligência artificial não está configurada.");
    console.error("[ia] falha na chamada", e);
    throw new AppError("INVALID", "O serviço de IA não respondeu. Tente novamente em instantes.");
  }
  await db.aiUsage.create({
    data: {
      companyId: ctx.companyId!, userId: ctx.userId, agent,
      provider: res.provider, model: res.model,
      inputTokens: res.inputTokens, outputTokens: res.outputTokens,
      costMicros: res.testMode ? 0 : estimateCostMicros(res.model, res.inputTokens, res.outputTokens) + (res.webSearches ?? 0) * WEB_SEARCH_MICROS,
    },
  });
  return res;
}

const settingsSchema = z.object({
  enabled: z.boolean(),
  tutorEnabled: z.boolean(),
  authoringEnabled: z.boolean(),
  adminEnabled: z.boolean(),
  marketingEnabled: z.boolean(),
  monthlyTokenLimit: z.coerce.number().int().min(0).max(1_000_000_000),
  userDailyMessages: z.coerce.number().int().min(1).max(10_000),
});

export async function saveAiSettings(ctx: AuthContext, form: FormData) {
  assertCan(ctx, "ai.manage");
  const data = settingsSchema.parse({
    enabled: form.get("enabled") === "on",
    tutorEnabled: form.get("tutorEnabled") === "on",
    authoringEnabled: form.get("authoringEnabled") === "on",
    adminEnabled: form.get("adminEnabled") === "on",
    marketingEnabled: form.get("marketingEnabled") === "on",
    monthlyTokenLimit: form.get("monthlyTokenLimit"),
    userDailyMessages: form.get("userDailyMessages"),
  });
  const companyId = ctx.companyId!;
  await db.$transaction(async (tx) => {
    await tx.aiSettings.upsert({ where: { companyId }, create: { companyId, ...data }, update: data });
    await audit({ action: "ai.settings_updated", companyId, actorUserId: ctx.userId, entityType: "AiSettings", entityId: companyId, metadata: data, ip: ctx.ip, userAgent: ctx.userAgent }, tx);
  });
}

/** Relatório de consumo do mês por agente e por usuário. */
export async function usageReport(ctx: AuthContext) {
  assertCan(ctx, "ai.manage");
  const companyId = ctx.companyId!;
  const since = monthStart();
  const [total, byAgent, byUser, settings] = await Promise.all([
    monthlyUsage(companyId),
    db.aiUsage.groupBy({ by: ["agent"], where: { companyId, createdAt: { gte: since } }, _sum: { inputTokens: true, outputTokens: true, costMicros: true }, _count: true }),
    db.aiUsage.groupBy({ by: ["userId"], where: { companyId, createdAt: { gte: since } }, _sum: { inputTokens: true, outputTokens: true }, _count: true, orderBy: { _count: { userId: "desc" } }, take: 10 }),
    getAiSettings(companyId),
  ]);
  const users = await db.user.findMany({ where: { id: { in: byUser.flatMap((u) => (u.userId ? [u.userId] : [])) } }, select: { id: true, name: true } });
  const names = new Map(users.map((u) => [u.id, u.name]));
  return {
    total, settings, status: aiStatus(),
    byAgent: byAgent.map((a) => ({ agent: a.agent, requests: a._count, tokens: (a._sum.inputTokens ?? 0) + (a._sum.outputTokens ?? 0), costMicros: a._sum.costMicros ?? 0 })),
    byUser: byUser.map((u) => ({ name: u.userId ? names.get(u.userId) ?? "—" : "—", requests: u._count, tokens: (u._sum.inputTokens ?? 0) + (u._sum.outputTokens ?? 0) })),
  };
}

export const AGENT_LABELS: Record<AiAgent, string> = {
  TUTOR: "Tutor do aluno",
  ADMIN: "Assistente administrativo",
  COURSE_BUILDER: "Criador de cursos",
  QUESTION_BUILDER: "Gerador de questões",
  MARKET_SPY: "Agente espião",
  SOCIAL_FACEBOOK: "Especialista em Facebook",
  SOCIAL_INSTAGRAM: "Especialista em Instagram",
  SOCIAL_TIKTOK: "Especialista em TikTok",
};

/** Texto padrão que marca respostas do modo de teste. */
export const TEST_MODE_NOTE = "Modo de teste: esta resposta foi montada pelo sistema, sem modelo de IA.";
