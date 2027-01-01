import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { invalid } from "@/lib/errors";
import { sniffFile, sniffImage, storage } from "@/lib/storage";
import { assertLimit } from "@/server/saas/limits";

/**
 * Importa um curso pronto (pasta fora do repositório, porque traz o gabarito) como RASCUNHO.
 * Nunca publica, nunca define preço e nunca altera um curso que já existe com o mesmo código:
 * o que a equipe editou no painel fica preservado.
 */
const lessonSchema = z.object({ titulo: z.string().trim().min(3).max(200), minutos: z.number().int().positive() });
const courseSchema = z.object({
  codigo: z.string().regex(/^[A-Z0-9-]{2,20}$/),
  slug: z.string().regex(/^[a-z0-9-]{3,70}$/),
  nome: z.string().trim().min(3).max(160),
  versao: z.string(),
  subtitulo: z.string().trim().max(200),
  descricao: z.string().trim().max(10_000),
  objetivos: z.string().trim().max(5_000),
  publico: z.string().trim().max(2_000),
  prerequisitos: z.string().trim().max(2_000),
  conteudo: z.array(z.string().trim().min(3)).min(1),
  baseLegal: z.string().optional(),
  bloqueio: z.string().trim().min(10).optional(), // impedimento conhecido: o curso entra sem emissão de certificado
  categoria: z.string().optional(),
  modalidade: z.enum(["PRESENCIAL", "HIBRIDO", "ONLINE", "AO_VIVO", "GRAVADO"]),
  cargaHoras: z.number().positive(),
  validadeMeses: z.number().int().min(1).max(240).nullable().optional(),
  notaMinima: z.number().int().min(0).max(100),
  exigePratica: z.boolean(),
  provaQuestoes: z.number().int().positive(),
  provaMinutos: z.number().int().positive(),
  modulos: z.array(z.object({ titulo: z.string().trim().min(3).max(200), aulas: z.array(lessonSchema).min(1) })).min(1),
});
const questionSchema = z.object({
  id: z.string().min(3),
  module: z.number().int().positive(),
  type: z.enum(["SINGLE", "MULTIPLE", "TRUE_FALSE"]),
  difficulty: z.number().int().min(1).max(3),
  statement: z.string().trim().min(5).max(5_000),
  options: z.array(z.object({ text: z.string().trim().min(1).max(1_000), correct: z.boolean() })).min(2).max(8),
  explanation: z.string().trim().max(2_500),
  reference: z.string().trim().max(400).optional(),
});

/** Lê e confere a pasta do curso; lança erro com o motivo quando algo não fecha. */
export async function readCoursePackage(dir: string) {
  const json = async (f: string) => JSON.parse(await readFile(path.join(dir, f), "utf8")) as unknown;
  const course = courseSchema.parse(await json("curso.json"));
  const questions = z.array(questionSchema).parse(await json("questoes.json"));
  const minutes = course.modulos.flatMap((m) => m.aulas).reduce((s, a) => s + a.minutos, 0);
  if (minutes !== Math.round(course.cargaHoras * 60)) throw invalid(`${course.codigo}: as aulas somam ${minutes} minutos e a carga horária é de ${course.cargaHoras} horas.`);
  if (questions.length < course.provaQuestoes) throw invalid(`${course.codigo}: a prova sorteia ${course.provaQuestoes} questões e o banco tem ${questions.length}.`);
  if (new Set(questions.map((q) => q.id)).size !== questions.length) throw invalid(`${course.codigo}: há questões com o mesmo id.`);
  for (const q of questions) {
    const right = q.options.filter((o) => o.correct).length;
    if (right < 1 || (q.type !== "MULTIPLE" && right !== 1)) throw invalid(`${q.id}: gabarito inválido.`);
    if (q.type === "TRUE_FALSE" && q.options.length !== 2) throw invalid(`${q.id}: verdadeiro ou falso precisa de duas alternativas.`);
  }
  const optional = async (f: string) => (existsSync(path.join(dir, f)) ? readFile(path.join(dir, f)) : null);
  const [cover, handout] = await Promise.all([optional("capa.jpg"), optional("apostila.pdf")]);
  if (cover && !sniffImage(cover)) throw invalid(`${course.codigo}: capa.jpg não é uma imagem.`);
  if (handout && sniffFile(handout)?.family !== "pdf") throw invalid(`${course.codigo}: apostila.pdf não é um PDF.`);
  return { course, questions, cover, handout };
}

export async function importCoursePackage(dir: string, target: { companyId: string; ownerId: string }) {
  const { companyId, ownerId } = target;
  const { course: c, questions, cover, handout } = await readCoursePackage(dir);
  const existing = await db.course.findFirst({ where: { companyId, OR: [{ code: c.codigo }, { slug: c.slug }] }, select: { id: true } });
  if (existing) return { created: false as const, code: c.codigo, courseId: existing.id };

  const member = await db.membership.findFirst({ where: { userId: ownerId, companyId, status: "ACTIVE" } });
  if (!member) throw invalid("A pessoa responsável precisa ter vínculo ativo com a empresa.");
  const category = c.categoria ? await db.category.findFirst({ where: { companyId, name: c.categoria }, select: { id: true } }) : null;
  const presential = c.modalidade === "PRESENCIAL" || c.modalidade === "HIBRIDO";
  // No curso híbrido, só a prática é sempre presencial; a teoria segue o que a escola definir para a turma.
  // No curso on-line, a aula nasce com o estudo da apostila: sem nenhum conteúdo, ela não poderia ser concluída.
  const activity = (title: string, minutes: number) =>
    !presential
      ? { title: "Estudo da apostila", body: `Tempo previsto: ${minutes} minutos.\n\nEstude o tema desta aula na apostila e marque como concluída só depois do estudo.` }
      : c.modalidade === "PRESENCIAL" || /^prática|\(presencial\)/i.test(title)
      ? { title: "Atividade presencial", body: `Esta aula é presencial e dura ${minutes} minutos.\n\nMarque como concluída só depois de participar. A presença e a prática são registradas pela equipe do curso.` }
      : { title: "Aula teórica", body: `Esta aula teórica dura ${minutes} minutos. A escola informa se a sua turma terá a teoria presencial ou on-line.\n\nEstude o tema na apostila e marque como concluída só depois de participar da aula.` };
  const written: string[] = [];

  try {
    const courseId = await db.$transaction(async (tx) => {
      await assertLimit(companyId, "courses", 1, tx);
      if (handout) await assertLimit(companyId, "storage", handout.length, tx);
      // Sem priceCents: o preço é decisão da escola e fica para o painel.
      const course = await tx.course.create({
        data: {
          companyId, ownerId, categoryId: category?.id, status: "DRAFT",
          code: c.codigo, slug: c.slug, title: c.nome, subtitle: c.subtitulo, description: c.descricao, objectives: c.objetivos,
          targetAudience: c.publico, prerequisitesText: c.prerequisitos,
          syllabus: [...c.conteudo, ...(c.baseLegal ? [`Base legal: ${c.baseLegal}`] : [])].join("\n"),
          workloadMinutes: Math.round(c.cargaHoras * 60), modality: c.modalidade, minGrade: c.notaMinima,
          minAttendance: presential ? 100 : null, requiresPractical: c.exigePratica,
          certificateEnabled: !c.bloqueio, certificateValidityMonths: c.validadeMeses ?? null,
        },
      });
      if (cover) {
        const coverKey = `companies/${companyId}/imagens/curso-${course.id}-1.jpg`;
        written.push(coverKey);
        await storage.put(coverKey, cover);
        await tx.course.update({ where: { id: course.id }, data: { coverKey, coverVersion: 1 } });
      }

      let position = 1;
      if (handout) {
        const asset = await tx.mediaAsset.create({
          data: { companyId, uploadedById: ownerId, kind: "PDF", originalName: `apostila-${c.slug}.pdf`, mime: "application/pdf", sizeBytes: BigInt(handout.length), expectedBytes: BigInt(handout.length), storageKey: "pending", status: "PROCESSING" },
        });
        const storageKey = `companies/${companyId}/assets/${asset.id}/original.pdf`;
        written.push(storageKey);
        await storage.put(storageKey, handout);
        await tx.mediaAsset.update({ where: { id: asset.id }, data: { storageKey } });
        const mod = await tx.module.create({ data: { courseId: course.id, title: "Material do curso", position: position++ } });
        // Duração zero: a leitura da apostila não entra na carga horária.
        await tx.lesson.create({
          data: {
            courseId: course.id, moduleId: mod.id, title: "Apostila do participante", position: 1, durationMinutes: 0,
            items: { create: { position: 1, type: "PDF", title: "Apostila", assetId: asset.id, allowDownload: true } },
          },
        });
      }
      for (const m of c.modulos) {
        const mod = await tx.module.create({ data: { courseId: course.id, title: m.titulo, position: position++ } });
        for (const [i, a] of m.aulas.entries()) {
          await tx.lesson.create({
            data: {
              courseId: course.id, moduleId: mod.id, title: a.titulo, position: i + 1, durationMinutes: a.minutos,
              items: { create: { position: 1, type: "TEXT", ...activity(a.titulo, a.minutos) } },
            },
          });
        }
      }

      const ids: string[] = [];
      for (const q of questions) {
        const created = await tx.question.create({
          data: {
            companyId, courseId: course.id, type: q.type, statement: q.statement, difficulty: q.difficulty, createdById: ownerId,
            explanation: q.reference ? `${q.explanation}\n\nReferência: ${q.reference}` : q.explanation,
            tags: [`módulo ${q.module}`, q.id.toLowerCase()],
            options: { create: q.options.map((o, i) => ({ ...o, position: i + 1 })) },
          },
          select: { id: true },
        });
        ids.push(created.id);
      }
      // A prova já fica ativa dentro do curso em rascunho: assim o curso não pode ser publicado sem a prova valer.
      await tx.exam.create({
        data: {
          courseId: course.id, title: "Avaliação final", kind: "FINAL", status: "PUBLISHED", position: 1,
          instructions: `São ${c.provaQuestoes} questões sorteadas e ${c.provaMinutos} minutos. A nota mínima é ${c.notaMinima}%. Você tem duas tentativas.`,
          drawCount: c.provaQuestoes, timeLimitMinutes: c.provaMinutos, maxAttempts: 2, passingGrade: c.notaMinima, shuffle: true,
          questions: { create: ids.map((questionId, i) => ({ questionId, position: i + 1 })) },
        },
      });
      await audit({ action: "course.imported", companyId, entityType: "course", entityId: course.id, metadata: { code: c.codigo, version: c.versao, questions: ids.length, handout: !!handout, ...(c.bloqueio ? { blocked: c.bloqueio } : {}) } }, tx);
      return course.id;
    }, { timeout: 120_000, maxWait: 10_000 });
    return { created: true as const, code: c.codigo, courseId, questions: questions.length, blocked: c.bloqueio };
  } catch (e) {
    await Promise.all(written.map((k) => storage.remove(k)));
    throw e;
  }
}
