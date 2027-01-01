/**
 * Importa cursos prontos como RASCUNHO, sem preço e sem publicar.
 *
 *   npm run cursos:importar -- [--responsavel=pessoa@escola.com.br] [--empresa=slug] [--pasta=caminho] [--conferir] [curso ...]
 *
 * A pasta padrão é conteudo/cursos, que fica fora do Git porque traz o gabarito das provas.
 * Sem --responsavel, quem responde é o Proprietário da plataforma, quando existe um só.
 * --conferir só valida os arquivos, sem tocar no banco. Curso que já existe (mesmo código ou endereço) é pulado.
 */
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { db } from "../src/lib/db";
import { importCoursePackage, readCoursePackage } from "../src/server/course-import";

async function main() {
  const args = process.argv.slice(2);
  const opt = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3).trim();
  const root = path.resolve(opt("pasta") ?? path.join(__dirname, "../conteudo/cursos"));
  if (!existsSync(root)) throw new Error(`Pasta de cursos não encontrada: ${root}`);
  const chosen = args.filter((a) => !a.startsWith("--"));
  const dirs = chosen.length
    ? chosen.map((d) => (existsSync(d) ? path.resolve(d) : path.join(root, d)))
    : readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => path.join(root, d.name)).sort();

  if (args.includes("--conferir")) {
    const seen = new Set<string>();
    for (const dir of dirs) {
      const p = await readCoursePackage(dir);
      for (const k of [p.course.codigo, p.course.slug]) {
        if (seen.has(k)) throw new Error(`Código ou endereço repetido entre os cursos: ${k}`);
        seen.add(k);
      }
      console.log(`✓ ${p.course.codigo}: ${p.course.cargaHoras} h, ${p.questions.length} questões, ${p.handout ? "com" : "SEM"} apostila`);
    }
    return;
  }

  const company = await db.company.findUnique({ where: { slug: opt("empresa") ?? process.env.DEFAULT_COMPANY_SLUG ?? "resgate-e-combate" }, select: { id: true, name: true } });
  if (!company) throw new Error("Empresa não encontrada.");
  const email = (opt("responsavel") ?? process.env.SEED_OWNER_EMAIL ?? "").toLowerCase();
  const owners = await db.user.findMany({
    where: email ? { email } : { status: "ACTIVE", platformRole: { companyId: null, key: "owner" }, memberships: { some: { companyId: company.id, status: "ACTIVE" } } },
    select: { id: true },
    take: 2,
  });
  if (!owners.length) throw new Error(email ? "Não há usuário com o e-mail informado." : "Nenhum Proprietário encontrado. Crie um antes ou informe --responsavel=pessoa@escola.com.br");
  if (owners.length > 1) throw new Error("Há mais de um Proprietário. Informe quem responde pelos cursos: --responsavel=pessoa@escola.com.br");
  const owner = owners[0];

  for (const dir of dirs) {
    const r = await importCoursePackage(dir, { companyId: company.id, ownerId: owner.id });
    console.log(r.created ? `✓ ${r.code}: rascunho criado com ${r.questions} questões` : `- ${r.code}: já existe, nada foi alterado`);
    if (r.created && r.blocked) console.log(`  ! NÃO PUBLICAR ${r.code}: ${r.blocked} O certificado ficou desligado.`);
  }
  console.log("Os cursos estão em rascunho. Defina o preço e publique no painel depois da aprovação do responsável técnico.");
}

main().then(() => db.$disconnect()).catch(async (e) => { console.error(e instanceof Error ? e.message : e); await db.$disconnect(); process.exit(1); });
