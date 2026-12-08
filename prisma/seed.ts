/**
 * Seed idempotente: cargos de sistema (16 perfis), empresa inicial e
 * Proprietário da plataforma. Pode ser executado várias vezes.
 */
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import bcrypt from "bcryptjs";
import { SYSTEM_ROLES } from "../src/lib/rbac/permissions";
import { DEFAULT_CATEGORIES } from "../src/lib/default-categories";

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

async function main() {
  for (const r of SYSTEM_ROLES) {
    const existing = await db.role.findFirst({ where: { companyId: null, key: r.key } });
    if (existing) {
      await db.role.update({ where: { id: existing.id }, data: { name: r.name, description: r.description, scope: r.scope, isSystem: true, permissions: r.permissions } });
    } else {
      await db.role.create({ data: { companyId: null, key: r.key, name: r.name, description: r.description, scope: r.scope, isSystem: true, permissions: r.permissions } });
    }
  }
  console.log(`✓ ${SYSTEM_ROLES.length} cargos de sistema`);

  const slug = process.env.DEFAULT_COMPANY_SLUG ?? "resgate-e-combate";
  const company = await db.company.upsert({
    where: { slug },
    update: {},
    create: {
      slug,
      name: "Resgate e Combate Serviços e Treinamentos",
      enabledModes: ["own_school", "training_company", "single_courses", "corporate_school", "mentorship_platform"],
      branding: { create: { displayName: "Resgate e Combate", tagline: "Serviços e Treinamentos" } },
    },
  });
  console.log(`✓ Empresa inicial: ${company.name}`);

  // Categorias iniciais (somente se a empresa ainda não tiver nenhuma; editáveis depois)
  if ((await db.category.count({ where: { companyId: company.id } })) === 0) {
    const slug = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    await db.category.createMany({ data: DEFAULT_CATEGORIES.map((name, i) => ({ companyId: company.id, name, slug: slug(name), position: i + 1 })) });
    console.log(`✓ ${DEFAULT_CATEGORIES.length} categorias iniciais`);
  }

  const email = process.env.SEED_OWNER_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_OWNER_PASSWORD;
  if (!email || !password) {
    console.log("! SEED_OWNER_EMAIL/SEED_OWNER_PASSWORD vazios: Proprietário não criado.");
    return;
  }
  if (password.length < 10) throw new Error("SEED_OWNER_PASSWORD precisa ter pelo menos 10 caracteres.");
  const ownerRole = await db.role.findFirstOrThrow({ where: { companyId: null, key: "owner" } });
  const adminRole = await db.role.findFirstOrThrow({ where: { companyId: null, key: "company_admin" } });
  const existing = await db.user.findUnique({ where: { email } });
  const owner = existing
    ? await db.user.update({ where: { id: existing.id }, data: { platformRoleId: ownerRole.id } })
    : await db.user.create({
        data: {
          email,
          name: process.env.SEED_OWNER_NAME || "Proprietário da plataforma",
          passwordHash: await bcrypt.hash(password, 12),
          status: "ACTIVE",
          emailVerifiedAt: new Date(),
          platformRoleId: ownerRole.id,
        },
      });
  await db.membership.upsert({
    where: { userId_companyId: { userId: owner.id, companyId: company.id } },
    update: {},
    create: { userId: owner.id, companyId: company.id, roleId: adminRole.id },
  });
  console.log(`✓ Proprietário: ${owner.email}${existing ? " (já existia)" : ""}`);
}

main().then(() => db.$disconnect()).catch(async (e) => { console.error(e); await db.$disconnect(); process.exit(1); });
