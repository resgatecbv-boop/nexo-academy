import { execSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

/** Prepara um banco de testes separado (nome terminando em _test), com migrações e cargos de sistema. */
export default async function setup() {
  const url = process.env.TEST_DATABASE_URL ?? "postgresql://postgres@localhost:5432/nexo_test?schema=public";
  if (!/\/[a-z0-9_]+_test(\?|$)/i.test(url)) throw new Error("TEST_DATABASE_URL precisa apontar para um banco *_test.");
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  await db.$executeRawUnsafe("DROP SCHEMA IF EXISTS public CASCADE");
  await db.$executeRawUnsafe("CREATE SCHEMA public");
  await db.$disconnect();
  const env = { ...process.env, DATABASE_URL: url, SEED_OWNER_EMAIL: "", SEED_OWNER_PASSWORD: "" };
  execSync("npx prisma migrate deploy", { env, stdio: "inherit" });
  execSync("npx tsx prisma/seed.ts", { env, stdio: "inherit" });
}
