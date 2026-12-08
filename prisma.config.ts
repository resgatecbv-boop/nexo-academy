import { defineConfig } from "prisma/config";

// O Prisma 7 não lê o .env sozinho. Em desenvolvimento carregamos o .env (se existir);
// em produção (Docker) as variáveis já vêm do ambiente e o arquivo não existe.
try {
  process.loadEnvFile();
} catch {
  // sem .env: segue com o ambiente
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations", seed: "tsx prisma/seed.ts" },
  datasource: { url: process.env.DATABASE_URL },
});
