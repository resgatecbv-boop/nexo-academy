import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { PDFDocument } from "pdf-lib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { storage } from "@/lib/storage";
import { importCoursePackage, readCoursePackage } from "@/server/course-import";
import { makeCompany, makeUser } from "./helpers";

// Pacotes fictícios: os cursos reais trazem o gabarito e ficam fora do repositório.
const base = {
  codigo: "TESTE-01", slug: "curso-teste", nome: "Curso de teste", versao: "0.1", subtitulo: "Subtítulo", descricao: "Descrição",
  objetivos: "Objetivo", publico: "Público", prerequisitos: "Nenhum", conteudo: ["Tema um"], categoria: "Trabalho em Altura",
  modalidade: "PRESENCIAL", cargaHoras: 2, validadeMeses: 24, notaMinima: 70, exigePratica: true, provaQuestoes: 2, provaMinutos: 10,
  modulos: [{ titulo: "Módulo um", aulas: [{ titulo: "Teoria 1: tema", minutos: 60 }, { titulo: "Prática 1: tema (presencial)", minutos: 60 }] }],
};
const bank = [1, 2, 3].map((n) => ({
  id: `T-${n}`, module: 1, type: "SINGLE", difficulty: 1, statement: `Pergunta fictícia ${n}?`, explanation: "Porque sim.", reference: "Fonte",
  options: [{ text: "Certa", correct: true }, { text: "Errada", correct: false }],
}));
const dirs: string[] = [];
let main: string;

async function pack(changes: object = {}, questions: unknown = bank) {
  const dir = await mkdtemp(path.join(tmpdir(), "nexo-curso-"));
  dirs.push(dir);
  const pdf = await PDFDocument.create();
  pdf.addPage();
  await writeFile(path.join(dir, "curso.json"), JSON.stringify({ ...base, ...changes }));
  await writeFile(path.join(dir, "questoes.json"), JSON.stringify(questions));
  await writeFile(path.join(dir, "apostila.pdf"), await pdf.save());
  await writeFile(path.join(dir, "capa.jpg"), Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]));
  return dir;
}

async function setup() {
  const company = await makeCompany("Importação");
  const { user } = await makeUser({ companyId: company.id, roleKey: "company_admin" });
  return { companyId: company.id, ownerId: user.id };
}

beforeAll(async () => { main = await pack(); });
afterAll(() => Promise.all(dirs.map((d) => rm(d, { recursive: true, force: true }))));

describe("importação de cursos prontos", () => {
  it("cria o curso em rascunho, presencial, com prática, frequência, apostila e prova", async () => {
    const r = await importCoursePackage(main, await setup());
    expect(r.created).toBe(true);
    const c = await db.course.findUniqueOrThrow({ where: { id: r.courseId }, include: { lessons: { include: { items: { include: { asset: true } } } }, exams: { include: { _count: { select: { questions: true } } } }, _count: { select: { questions: true, enrollments: true } } } });
    expect(c).toMatchObject({ status: "DRAFT", modality: "PRESENCIAL", requiresPractical: true, minAttendance: 100, minGrade: 70, certificateEnabled: true, certificateValidityMonths: 24, workloadMinutes: 120, promoPriceCents: null });
    expect(c.lessons.reduce((s, l) => s + l.durationMinutes, 0)).toBe(120);
    expect(c._count).toEqual({ questions: 3, enrollments: 0 });
    expect(c.exams).toHaveLength(1);
    expect(c.exams[0]).toMatchObject({ kind: "FINAL", status: "PUBLISHED", drawCount: 2, maxAttempts: 2, passingGrade: 70, timeLimitMinutes: 10 });
    expect(c.exams[0]._count.questions).toBe(3);
    const items = c.lessons.flatMap((l) => l.items);
    expect(items.filter((i) => i.type === "TEXT").map((i) => i.title)).toEqual(["Atividade presencial", "Atividade presencial"]);
    const asset = items.find((i) => i.type === "PDF")!.asset!;
    expect(asset.status).toBe("PROCESSING");
    expect(await storage.size(asset.storageKey)).toBe(Number(asset.sizeBytes));
  });

  it("curso híbrido: só a prática é descrita como presencial", async () => {
    const r = await importCoursePackage(await pack({ modalidade: "HIBRIDO" }), await setup());
    const items = await db.lessonItem.findMany({ where: { type: "TEXT", lesson: { courseId: r.courseId } }, orderBy: { lesson: { position: "asc" } } });
    expect(items.map((i) => i.title)).toEqual(["Aula teórica", "Atividade presencial"]);
  });

  it("curso on-line não exige frequência e toda aula tem conteúdo para concluir", async () => {
    const r = await importCoursePackage(await pack({ modalidade: "ONLINE", exigePratica: false }), await setup());
    const c = await db.course.findUniqueOrThrow({ where: { id: r.courseId }, include: { lessons: { include: { _count: { select: { items: true } } } } } });
    expect(c).toMatchObject({ modality: "ONLINE", minAttendance: null, requiresPractical: false });
    expect(c.lessons.every((l) => l._count.items === 1)).toBe(true);
  });

  it("curso com impedimento conhecido entra em rascunho e sem certificado", async () => {
    const r = await importCoursePackage(await pack({ bloqueio: "Falta designar o engenheiro." }), await setup());
    expect(r).toMatchObject({ created: true, blocked: "Falta designar o engenheiro." });
    expect(await db.course.findUniqueOrThrow({ where: { id: r.courseId } })).toMatchObject({ status: "DRAFT", certificateEnabled: false });
  });

  it("não altera um curso que já existe", async () => {
    const target = await setup();
    const first = await importCoursePackage(main, target);
    await db.course.update({ where: { id: first.courseId }, data: { title: "Nome editado no painel" } });
    expect(await importCoursePackage(main, target)).toMatchObject({ created: false, courseId: first.courseId });
    expect((await db.course.findUniqueOrThrow({ where: { id: first.courseId } })).title).toBe("Nome editado no painel");
    expect(await db.course.count({ where: { companyId: target.companyId } })).toBe(1);
  });

  it("recusa responsável de outra empresa e não deixa nada pela metade", async () => {
    const a = await setup(), b = await setup();
    await expect(importCoursePackage(main, { companyId: a.companyId, ownerId: b.ownerId })).rejects.toThrow(/vínculo ativo/);
    expect(await db.course.count({ where: { companyId: a.companyId } })).toBe(0);
  });

  it("recusa pacote com gabarito, carga horária ou banco errados", async () => {
    const wrong = bank.map((q, i) => (i ? q : { ...q, options: q.options.map((o) => ({ ...o, correct: false })) }));
    await expect(readCoursePackage(await pack({}, wrong))).rejects.toThrow(/gabarito/);
    await expect(readCoursePackage(await pack({ cargaHoras: 9 }))).rejects.toThrow(/carga horária/);
    await expect(readCoursePackage(await pack({ provaQuestoes: 4 }))).rejects.toThrow(/sorteia/);
    await expect(readCoursePackage(await pack({}, [...bank, bank[0]]))).rejects.toThrow(/mesmo id/);
  });

  it("os pacotes reais ficam fora do Git", async () => {
    expect(await readFile(path.resolve(__dirname, "../.gitignore"), "utf8")).toMatch(/^conteudo\/$/m);
  });
});
