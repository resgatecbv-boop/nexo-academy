/** Erros de domínio com mensagem segura para exibir ao usuário. */
export class AppError extends Error {
  constructor(public code: "FORBIDDEN" | "NOT_FOUND" | "INVALID" | "CONFLICT" | "UNAUTHENTICATED" | "RATE_LIMITED", message: string) {
    super(message);
  }
}
export const forbidden = (msg = "Você não tem permissão para esta ação.") => new AppError("FORBIDDEN", msg);
export const notFound = (msg = "Registro não encontrado.") => new AppError("NOT_FOUND", msg);
export const invalid = (msg: string) => new AppError("INVALID", msg);
export const conflict = (msg: string) => new AppError("CONFLICT", msg);

export type ActionState = { ok?: boolean; error?: string; message?: string; fieldErrors?: Record<string, string[]> } | undefined;

/** Converte qualquer erro em estado de formulário sem vazar detalhes internos. */
export function toActionState(e: unknown): ActionState {
  if (e instanceof AppError) return { error: e.message };
  if (e && typeof e === "object" && "issues" in e && Array.isArray((e as { issues: unknown[] }).issues)) {
    const issues = (e as { issues: { path: (string | number)[]; message: string }[] }).issues;
    const fieldErrors: Record<string, string[]> = {};
    for (const i of issues) {
      const k = String(i.path[0] ?? "form");
      (fieldErrors[k] ??= []).push(i.message);
    }
    return { error: issues[0]?.message ?? "Dados inválidos.", fieldErrors };
  }
  console.error(e);
  return { error: "Não foi possível concluir a operação. Tente novamente." };
}
