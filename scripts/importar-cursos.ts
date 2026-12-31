/**
 * Importa os cursos prontos de conteudo/cursos como RASCUNHO, sem preço e sem publicar.
 *
 *   npm run cursos:importar -- --responsavel=pessoa@escola.com.br [--empresa=slug] [--conferir] [pasta ...]
 *
 * --conferir só valida os arquivos, sem tocar no banco. Curso que já existe (mesmo código ou endereço) é pulado.
 */
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { db } from "../src/lib/db";
import { importCoursePackage, readCoursePackage } from "../src/server/course-import";

async function main() {
  const args = process.argv.slice(2);
  const opt = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3).trim();
  const root = path.resolve(__dirname, "../conteudo/cursos");
  const chosen = args.filter((a) => !a.startsWith("--"));
  const dirs = chosen.length
    ? chosen.map((d) => (existsSync(d) ? path.resolve(d) : path.join(root, d)))
    : readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => path.join(root, d.name)).sort();

  if (args.includes("--conferir")) {
    for (const dir of dirs) {
      const p = await readCoursePackage(dir);
      console.log(`✓ ${p.course.codigo}: ${p.course.cargaHoras} h, ${p.questions.length} questões, ${p.handout ? "com" : "SEM"} apostila`);
    }
    return;
  }

  const email = (opt("responsavel") ?? process.env.SEED_OWNER_EMAIL ?? "").toLowerCase();
  if (!email) throw new Error("Informe quem responde pelos cursos: --responsavel=pessoa@escola.com.br");
  const company = await db.company.findUnique({ where: { slug: opt("empresa") ?? process.env.DEFAULT_COMPANY_SLUG ?? "resgate-e-combate" }, select: { id: true, name: true } });
  if (!company) throw new Error("Empresa não encontrada.");
  const owner = await db.user.findUnique({ where: { email }, select: { id: true } });
  if (!owner) throw new Error("Não há usuário com o e-mail informado.");

  for (const dir of dirs) {
    const r = await importCoursePackage(dir, { companyId: company.id, ownerId: owner.id });
    console.log(r.created ? `✓ ${r.code}: rascunho criado com ${r.questions} questões` : `- ${r.code}: já existe, nada foi alterado`);
  }
  console.log("Os cursos estão em rascunho. Defina o preço e publique no painel depois da aprovação do responsável técnico.");
}

main().then(() => db.$disconnect()).catch(async (e) => { console.error(e instanceof Error ? e.message : e); await db.$disconnect(); process.exit(1); });
