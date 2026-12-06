/** Logs estruturados (uma linha JSON por evento) para o coletor da hospedagem. Nunca registre segredos ou dados pessoais. */
type Level = "info" | "warn" | "error";
export function log(level: Level, msg: string, data: Record<string, unknown> = {}) {
  const line = JSON.stringify({ t: new Date().toISOString(), level, msg, ...data });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.info(line);
}
