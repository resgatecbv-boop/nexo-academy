/**
 * Demonstração das páginas de venda (somente desenvolvimento/homologação):
 * mentoria fictícia de Segurança do Trabalho com fotos reais (créditos em fotos/CREDITOS.md),
 * pacotes, turma, avaliações, cursos de NR com capa e o visual de vendas configurado.
 *
 *   npx tsx --env-file=.env scripts/demo-vendas/seed.ts
 *
 * Pode ser executado várias vezes: recria os dados da demonstração (e-mails @demo.nexo).
 * Senha de todos os usuários de demonstração: Demo@123456
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import bcrypt from "bcryptjs";
import { storage } from "../../src/lib/storage";

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
const dir = path.join(__dirname, "fotos");
const DAY = 86_400_000;

async function photo(companyId: string, name: string) {
  const key = `companies/${companyId}/imagens/demo-${name}.jpg`;
  await storage.put(key, await readFile(path.join(dir, `${name}.jpg`)));
  return key;
}

async function user(companyId: string, roleKey: string, email: string, name: string, passwordHash: string) {
  const role = await db.role.findFirstOrThrow({ where: { companyId: null, key: roleKey } });
  const u = await db.user.upsert({ where: { email }, update: { name }, create: { email, name, passwordHash, status: "ACTIVE", emailVerifiedAt: new Date() } });
  await db.membership.upsert({ where: { userId_companyId: { userId: u.id, companyId } }, update: { roleId: role.id }, create: { userId: u.id, companyId, roleId: role.id } });
  return u;
}

async function main() {
  const company = await db.company.findUniqueOrThrow({ where: { slug: process.env.DEFAULT_COMPANY_SLUG ?? "resgate-e-combate" } });
  const cid = company.id;
  const hash = await bcrypt.hash("Demo@123456", 10);

  // --manter: no ambiente on-line de demonstração (disco temporário), só repõe as fotos e o contador
  // se a demonstração já existe, sem apagar o que foi testado.
  if (process.argv.includes("--manter") && (await db.user.findUnique({ where: { email: "marcos.tavares@demo.nexo" } }))) {
    for (const f of await readdir(dir)) if (f.endsWith(".jpg")) await photo(cid, f.replace(/\.jpg$/, ""));
    const b = await db.branding.findUnique({ where: { companyId: cid } });
    if (b?.offerEndsAt && b.offerEndsAt < new Date()) await db.branding.update({ where: { companyId: cid }, data: { offerEndsAt: new Date(Date.now() + 5 * DAY) } });
    console.log("✓ Demonstração já existe: fotos repostas.");
    return;
  }

  // Limpa a demonstração anterior.
  await db.mentorProfile.deleteMany({ where: { companyId: cid, user: { email: { endsWith: "@demo.nexo" } } } });
  await db.course.deleteMany({ where: { companyId: cid, code: { startsWith: "DEMO-" } } });
  await db.communityPost.deleteMany({ where: { companyId: cid, author: { email: { endsWith: "@demo.nexo" } } } });

  // Visual de vendas: verde-limão sobre fundo escuro, contador de 5 dias e WhatsApp de exemplo.
  await db.branding.update({
    where: { companyId: cid },
    data: { salesHighlight: "#B8F34B", salesBackground: "#0B0F0C", salesWhatsapp: "5511999990000", salesWhatsappText: "Olá! Quero tirar uma dúvida sobre {item}.", offerEndsAt: new Date(Date.now() + 5 * DAY + 7 * 3_600_000), offerLabel: "Finaliza em" },
  });

  const mentorUser = await user(cid, "mentor", "marcos.tavares@demo.nexo", "Marcos Tavares", hash);
  const student = await user(cid, "student", "aluno@demo.nexo", "Aluno Demonstração", hash);
  const reviewers = await Promise.all(["Juliana Prado", "Diego Ramos", "Fernanda Lima", "Paulo Henrique"].map((n, i) => user(cid, "student", `avaliador${i + 1}@demo.nexo`, n, hash)));

  const mentor = await db.mentorProfile.create({
    data: {
      companyId: cid, userId: mentorUser.id, status: "ACTIVE",
      headline: "Segurança do Trabalho na prática: NRs, EPIs e carreira de técnico",
      bio: "Sou técnico e engenheiro de segurança do trabalho há 16 anos, com passagem por construção civil, indústria química e plataformas offshore.\n\nNa mentoria, você aprende o que realmente cai na prova e o que o mercado cobra: leitura das NRs, gestão de EPIs, permissão de trabalho em altura e em espaço confinado, investigação de acidentes e como montar um PGR que funciona no canteiro.",
      specialties: ["NR-35 Trabalho em altura", "NR-33 Espaço confinado", "NR-06 EPIs", "PGR e GRO", "Carreira de técnico"],
      highlights: [
        "Normas na prática: NR-06, NR-10, NR-18, NR-33 e NR-35 explicadas com casos reais de obra e indústria.",
        "Trabalho em altura: Análise de risco, ancoragem, linha de vida e permissão de trabalho sem enrolação.",
        "Espaço confinado: Monitoramento de atmosfera, vigia, resgate e a papelada que o auditor confere.",
        "16 anos de campo: Construção civil, indústria química e offshore. Mais de 300 profissionais orientados.",
      ],
      sessionMinutes: 60, bufferMinutes: 15, minNoticeHours: 12, cancelHours: 24,
      meetingUrl: "https://meet.google.com/abc-defg-hij",
      photoKey: await photo(cid, "mentor-foto"), coverKey: await photo(cid, "mentor-capa"), imageVersion: 1,
      availability: { create: [1, 2, 3, 4].flatMap((weekday) => [{ weekday, startMinute: 8 * 60, endMinute: 12 * 60 }, { weekday, startMinute: 18 * 60, endMinute: 21 * 60 }]) },
    },
  });

  const pkgs = [
    { title: "Diagnóstico de carreira em SST", description: "60 minutos para entender seu momento, revisar currículo e sair com um plano de estudo e de certificações.", sessions: 1, priceCents: 19700, validityDays: 30, cover: "pkg-diagnostico" },
    { title: "Trabalho em altura e espaço confinado", description: "NR-35 e NR-33 do jeito que a fiscalização cobra: análise de risco, permissão de trabalho e plano de resgate.", sessions: 3, priceCents: 49700, validityDays: 45, cover: "pkg-altura" },
    { title: "Rumo à aprovação: Técnico de Segurança", description: "4 encontros para concursos e processos seletivos: NRs mais cobradas, simulados comentados e entrevista.", sessions: 4, priceCents: 69000, validityDays: 60, cover: "pkg-aprovacao" },
    { title: "Liderança em SST na indústria", description: "8 sessões para quem coordena equipes: PGR, indicadores, CIPA, SIPAT e investigação de acidentes.", sessions: 8, priceCents: 129000, validityDays: 120, cover: "pkg-lideranca" },
  ];
  for (const p of pkgs) {
    await db.mentorshipPackage.create({ data: { companyId: cid, mentorId: mentor.id, title: p.title, description: p.description, sessions: p.sessions, priceCents: p.priceCents, validityDays: p.validityDays, coverKey: await photo(cid, p.cover), coverVersion: 1 } });
  }

  // Avaliações reais de sessões concluídas (alunos fictícios).
  const reviews = [
    [5, "Passei no processo seletivo da refinaria. Os simulados de NR-33 e NR-35 fizeram toda a diferença."],
    [5, "Montamos a permissão de trabalho em altura da obra juntos. Didática muito prática."],
    [4, "Ótimo conteúdo sobre PGR. Gostaria de mais material em vídeo, mas valeu muito."],
    [5, "Saí de cada sessão sabendo exatamente o que estudar. Recomendo para quem está começando."],
  ] as const;
  for (const [i, [rating, review]] of reviews.entries()) {
    const at = new Date(Date.now() - (8 + i * 9) * DAY);
    await db.mentorshipBooking.create({ data: { companyId: cid, mentorId: mentor.id, studentId: reviewers[i].id, startsAt: at, endsAt: new Date(at.getTime() + 3_600_000), status: "COMPLETED", topic: "Mentoria", rating, review, ratedAt: new Date(at.getTime() + 2 * 3_600_000) } });
  }

  // Turma com inscrições abertas.
  const start = new Date(Date.now() + 12 * DAY);
  start.setUTCHours(22, 0, 0, 0); // 19h em Brasília
  await db.mentorshipGroup.create({
    data: {
      companyId: cid, mentorId: mentor.id, status: "OPEN", capacity: 25, priceCents: 49700, minAttendancePercent: 75,
      title: "Turma Brigada de Incêndio e NR-23 · janeiro",
      description: "Quatro encontros ao vivo para quem vai liderar ou formar brigadas: dimensionamento pela NR-23 e normas do Corpo de Bombeiros, extintores e hidrantes, plano de abandono e simulado comentado.",
      meetingUrl: "https://meet.google.com/abc-defg-hij", coverKey: await photo(cid, "grupo-incendio"), coverVersion: 1,
      sessions: { create: [0, 7, 14, 21].map((d, i) => ({ title: `Encontro ${i + 1}`, startsAt: new Date(start.getTime() + d * DAY), endsAt: new Date(start.getTime() + d * DAY + 90 * 60_000) })) },
    },
  });

  // Cursos de NR com capa.
  const cat = await db.category.findFirst({ where: { companyId: cid }, orderBy: { position: "asc" } });
  const courses = [
    { code: "DEMO-NR35", slug: "nr-35-trabalho-em-altura", title: "NR-35: Trabalho em Altura", subtitle: "Capacitação presencial com análise de risco, sistemas de ancoragem e resgate. Certificado com validade de 2 anos.", price: 34900, promo: 24900, cover: "mentor-capa", hours: 8, presential: true },
    { code: "DEMO-NR06", slug: "nr-06-epi-na-pratica", title: "NR-06: EPI na prática", subtitle: "Seleção, CA, ficha de entrega e treinamento de uso. Tudo o que o auditor confere.", price: 19700, promo: null, cover: "curso-nr06", hours: 4, presential: false },
    { code: "DEMO-NR23", slug: "nr-23-prevencao-de-incendios", title: "NR-23: Prevenção e combate a incêndio", subtitle: "Extintores, rotas de fuga e plano de emergência para empresas de qualquer porte.", price: 29700, promo: 22900, cover: "curso-nr23", hours: 6, presential: false },
    { code: "DEMO-NR18", slug: "nr-18-seguranca-na-construcao", title: "NR-18: Segurança na construção civil", subtitle: "PGR da obra, andaimes, proteção coletiva e frentes de trabalho seguras.", price: 39700, promo: null, cover: "curso-nr18", hours: 12, presential: false },
  ];
  const created: Record<string, string> = {};
  for (const c of courses) {
    const course = await db.course.create({
      data: {
        companyId: cid, code: c.code, slug: c.slug, title: c.title, subtitle: c.subtitle, ownerId: mentorUser.id, categoryId: cat?.id,
        description: `${c.subtitle}\n\n${c.presential ? "Curso presencial, como a NR-35 exige, com teoria, prática com equipamento e material para imprimir." : "Curso on-line com aulas curtas, exemplos reais de campo e material para imprimir."}`,
        ...(c.presential ? { modality: "PRESENCIAL" as const, minAttendance: 100, minGrade: 70, requiresPractical: true, certificateValidityMonths: 24 } : {}),
        objectives: "Interpretar a norma, aplicar as exigências no dia a dia e evitar as não conformidades mais comuns em fiscalizações.",
        targetAudience: "Técnicos e estudantes de segurança do trabalho, supervisores, encarregados e membros de CIPA.",
        workloadMinutes: c.hours * 60, priceCents: c.price, promoPriceCents: c.promo, status: "PUBLISHED", certificateEnabled: true,
        coverKey: await photo(cid, c.cover), coverVersion: 1,
      },
    });
    created[c.code] = course.id;
    const mod = await db.module.create({ data: { courseId: course.id, title: "Fundamentos", position: 1 } });
    for (const [i, t] of ["Apresentação e objetivos da norma", "Responsabilidades da empresa e do trabalhador", "Análise de risco na prática", "Estudo de caso comentado"].entries()) {
      await db.lesson.create({ data: { courseId: course.id, moduleId: mod.id, title: t, position: i + 1, durationMinutes: 12 + i * 4, isPreview: i === 0 } });
    }
  }

  // Comunidade: espaço Geral e espaço da turma de NR-35 (aluno de demonstração matriculado nesse curso).
  const nr35 = created["DEMO-NR35"];
  const [juliana, diego, fernanda, paulo] = reviewers;
  for (const u of [student, ...reviewers]) await db.enrollment.create({ data: { companyId: cid, userId: u.id, courseId: nr35, source: "MANUAL" } });
  const ago = (h: number) => new Date(Date.now() - h * 3_600_000);
  const post = (authorId: string, body: string, extra: { courseId?: string; parentId?: string; kind?: "POST" | "QUESTION" | "ANNOUNCEMENT"; pinned?: boolean; at: Date; likes?: string[] }) =>
    db.communityPost.create({ data: { companyId: cid, authorId, body, courseId: extra.courseId ?? null, parentId: extra.parentId ?? null, kind: extra.kind ?? "POST", pinned: extra.pinned ?? false, createdAt: extra.at, likes: { create: (extra.likes ?? []).map((userId) => ({ userId })) } } });
  await post(mentorUser.id, "Aula ao vivo na próxima quinta, às 19h: \"As 10 não conformidades que mais aparecem em auditoria de NR-35\". O link chega por e-mail para quem está matriculado. Tragam suas dúvidas!", { kind: "ANNOUNCEMENT", pinned: true, at: ago(5), likes: [juliana.id, diego.id, fernanda.id, paulo.id, student.id] });
  const conquista = await post(fernanda.id, "Passei na prova de Técnico de Segurança da refinaria! 🎉 Os simulados de NR-33 e o material de permissão de trabalho foram decisivos. Obrigada, Marcos, e obrigada a todo mundo daqui que tirou minhas dúvidas.", { at: ago(20), likes: [juliana.id, diego.id, paulo.id, mentorUser.id] });
  await post(mentorUser.id, "Parabéns, Fernanda! Mérito todo seu. Conta para a turma como foi a entrevista?", { parentId: conquista.id, at: ago(19), likes: [fernanda.id] });
  await post(diego.id, "Que demais! Estou na mesma luta, prova em fevereiro.", { parentId: conquista.id, at: ago(17) });
  const duvida = await post(juliana.id, "Alguém tem um modelo de ficha de entrega de EPI que já passou por fiscalização? Quero conferir se a minha está completa (CA, data, assinatura, treinamento).", { kind: "QUESTION", at: ago(30), likes: [paulo.id] });
  await post(mentorUser.id, "Juliana, no curso de NR-06 tem o modelo comentado na aula 2. O ponto que mais reprova é faltar o registro do treinamento de uso junto da entrega.", { parentId: duvida.id, at: ago(28), likes: [juliana.id, diego.id] });
  const altura = await post(paulo.id, "Na análise de risco para telhado, vocês consideram a linha de vida provisória como proteção coletiva ou individual?", { courseId: nr35, kind: "QUESTION", at: ago(9), likes: [student.id] });
  await post(mentorUser.id, "Boa pergunta, Paulo. A linha de vida faz parte do sistema de proteção individual contra quedas (SPIQ), junto com o cinto e o talabarte. Vamos ver isso na aula 3 com um caso real.", { parentId: altura.id, courseId: nr35, at: ago(8), likes: [paulo.id, student.id] });

  console.log("✓ Demonstração criada. Aluno: aluno@demo.nexo · Mentor: marcos.tavares@demo.nexo · senha Demo@123456");
  console.log(`  Aluno sem créditos ainda (${student.email}); compre um pacote pelo simulador de pagamento para testar o agendamento.`);
}

main().then(() => db.$disconnect()).catch(async (e) => { console.error(e); await db.$disconnect(); process.exit(1); });
