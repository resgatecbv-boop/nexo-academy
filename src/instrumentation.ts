import type { Instrumentation } from "next";

/** Ao iniciar o servidor em produção, registra no log o que falta configurar (sem valores de segredos). */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "production") return;
  const { checkConfig } = await import("@/lib/config-check");
  const { log } = await import("@/lib/log");
  const checks = await checkConfig();
  for (const c of checks.filter((x) => x.level !== "ok")) log(c.level === "erro" ? "error" : "warn", "config", { area: c.area, item: c.item, message: c.message });
}

/** Erros não tratados viram uma linha JSON (rota, método, código do erro), sem dados do usuário. */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  const { log } = await import("@/lib/log");
  const e = err as Error & { digest?: string };
  log("error", "request_error", { path: request.path.split("?")[0], method: request.method, route: context.routePath, type: context.routeType, digest: e.digest, error: e.message?.slice(0, 300) });
};
