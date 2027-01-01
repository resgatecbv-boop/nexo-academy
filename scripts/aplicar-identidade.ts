/**
 * Aplica a identidade visual aprovada (cores, tema e logotipo) a uma empresa já cadastrada.
 *
 *   npm run identidade:aplicar                       # só mostra o que mudaria
 *   npm run identidade:aplicar -- --confirmar        # grava, guardando os valores anteriores
 *   npm run identidade:aplicar -- --desfazer         # volta aos valores anteriores
 *   … --empresa=slug                                 # outra empresa (padrão: DEFAULT_COMPANY_SLUG)
 *
 * Não mexe em cursos, capas nem textos. Os dados dos certificados já emitidos não mudam, só o desenho do PDF.
 */
import { db } from "../src/lib/db";
import { applyIdentity, undoIdentity } from "../src/server/apply-identity";

async function main() {
  const args = process.argv.slice(2);
  const unknown = args.filter((a) => !["--confirmar", "--desfazer"].includes(a) && !a.startsWith("--empresa="));
  if (unknown.length) throw new Error(`Opção desconhecida: ${unknown.join(", ")}`);
  const slug = args.find((a) => a.startsWith("--empresa="))?.slice(10) ?? process.env.DEFAULT_COMPANY_SLUG ?? "resgate-e-combate";
  const company = await db.company.findUnique({ where: { slug }, select: { id: true, name: true } });
  if (!company) throw new Error(`Empresa não encontrada: ${slug}`);

  if (args.includes("--desfazer")) {
    console.log((await undoIdentity(company.id)) ? `✓ ${company.name}: cores e logotipo anteriores de volta.` : `- ${company.name}: não há nada para desfazer.`);
    return;
  }
  const apply = args.includes("--confirmar");
  const changes = await applyIdentity(company.id, apply);
  if (!changes.length) return console.log(`- ${company.name}: a identidade visual já está aplicada.`);
  for (const c of changes) console.log(`  ${c.field}: ${c.from ?? "(vazio)"} → ${c.to}`);
  console.log(apply ? `✓ ${company.name}: identidade visual aplicada. Para voltar: npm run identidade:aplicar -- --desfazer` : "Nada foi gravado. Para aplicar: npm run identidade:aplicar -- --confirmar");
}

main().then(() => db.$disconnect()).catch(async (e) => { console.error(e instanceof Error ? e.message : e); await db.$disconnect(); process.exit(1); });
