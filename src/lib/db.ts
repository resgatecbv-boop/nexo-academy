import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

/**
 * Credenciais guardadas no banco ficam fora de toda consulta por padrão, para nunca irem parar
 * em props de componentes do navegador. Quem precisa delas pede com `select` explícito.
 */
const options = {
  log: process.env.NODE_ENV === "development" ? (["warn", "error"] as const) : (["error"] as const),
  omit: { company: { videoDrmSecret: true }, externalIntegration: { secret: true } },
} as const;

function create() {
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
    ...options,
    log: [...options.log],
  });
}

const globalForPrisma = globalThis as unknown as { prisma?: ReturnType<typeof create> };

export const db = globalForPrisma.prisma ?? create();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
