/* Conferência de prontidão: npm run verificar:producao (sai com código 1 se houver erro). */
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { checkConfig } from "../src/lib/config-check";

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const icon = { ok: "✓", aviso: "!", erro: "✗" } as const;
async function main() {
const checks = await checkConfig({ db: async () => { await db.$queryRaw`SELECT 1`; } });
let area = "";
for (const c of checks) {
  if (c.area !== area) { area = c.area; console.log(`\n${area}`); }
  console.log(`  ${icon[c.level]} ${c.item}: ${c.message}`);
}
const errors = checks.filter((c) => c.level === "erro").length, warns = checks.filter((c) => c.level === "aviso").length;
console.log(`\n${errors} erro(s), ${warns} aviso(s).${errors ? " A instalação NÃO está pronta para produção." : ""}`);
await db.$disconnect();
process.exit(errors ? 1 : 0);
}
void main();
