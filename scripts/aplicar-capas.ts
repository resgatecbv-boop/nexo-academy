/**
 * Coloca as capas e os banners prontos nos cursos já cadastrados, pelo endereço (slug) de cada curso.
 *
 *   npm run capas:aplicar -- --pasta=caminho                 # só mostra o que mudaria
 *   npm run capas:aplicar -- --pasta=caminho --confirmar     # grava, guardando as imagens anteriores
 *   npm run capas:aplicar -- --desfazer                      # volta às imagens anteriores
 *   … --empresa=slug                                         # outra empresa (padrão: DEFAULT_COMPANY_SLUG)
 *
 * A pasta traz capas/<slug>.jpg e banners/<slug>.jpg e fica fora do Git (arquivos grandes).
 */
import path from "node:path";
import { db } from "../src/lib/db";
import { applyCovers, undoCovers } from "../src/server/apply-covers";

async function main() {
  const args = process.argv.slice(2);
  const opt = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3).trim();
  const unknown = args.filter((a) => !["--confirmar", "--desfazer"].includes(a) && !/^--(empresa|pasta)=/.test(a));
  if (unknown.length) throw new Error(`Opção desconhecida: ${unknown.join(", ")}`);
  const slug = opt("empresa") ?? process.env.DEFAULT_COMPANY_SLUG ?? "resgate-e-combate";
  const company = await db.company.findUnique({ where: { slug }, select: { id: true, name: true } });
  if (!company) throw new Error(`Empresa não encontrada: ${slug}`);

  if (args.includes("--desfazer")) {
    const n = await undoCovers(company.id);
    console.log(n ? `✓ ${n} curso(s) com as imagens anteriores de volta.` : "- Não há nada para desfazer.");
    return;
  }
  const dir = opt("pasta");
  if (!dir) throw new Error("Informe a pasta das imagens: --pasta=caminho");
  const apply = args.includes("--confirmar");
  const r = await applyCovers(company.id, path.resolve(dir), apply);
  for (const t of r.changed) console.log(`  ${apply ? "✓" : "•"} ${t}`);
  if (r.without.length) console.log(`Cursos sem imagem no arquivo (ficam como estão): ${r.without.join("; ")}`);
  if (r.unknown.length) console.log(`Imagens sem curso com esse endereço: ${r.unknown.join(", ")}`);
  console.log(apply ? `✓ ${r.changed.length} curso(s) com capa e banner novos.` : `${r.changed.length} curso(s) mudariam. Nada foi gravado.`);
}

main().then(() => db.$disconnect()).catch(async (e) => { console.error(e instanceof Error ? e.message : e); await db.$disconnect(); process.exit(1); });
