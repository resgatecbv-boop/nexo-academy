import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { storage } from "@/lib/storage";
import { importCoursePackage, readCoursePackage } from "@/server/course-import";
import { makeCompany, makeUser } from "./helpers";

const root = path.resolve(__dirname, "../conteudo/cursos");
const nr35 = path.join(root, "nr-35-formacao");

async function setup() {
  const company = await makeCompany("Importação");
  const { user } = await makeUser({ companyId: company.id, roleKey: "company_admin" });
  return { companyId: company.id, ownerId: user.id };
}

describe("importação de cursos prontos", () => {
  it.each(readdirSync(root))("o pacote %s está íntegro e completo", async (dir) => {
    const p = await readCoursePackage(path.join(root, dir));
    expect(p.course.slug).toBe(dir);
    expect(p.questions.length).toBeGreaterThanOrEqual(50);
    expect(p.handout).not.toBeNull();
    expect(p.cover).not.toBeNull();
  });

  it("cria o curso em rascunho, presencial, com prática, frequência, apostila e prova", async () => {
    const target = await setup();
    const r = await importCoursePackage(nr35, target);
    expect(r.created).toBe(true);
    const c = await db.course.findUniqueOrThrow({ where: { id: r.courseId }, include: { lessons: { include: { items: { include: { asset: true } } } }, exams: { include: { _count: { select: { questions: true } } } }, _count: { select: { questions: true, enrollments: true } } } });
    expect(c).toMatchObject({ status: "DRAFT", modality: "PRESENCIAL", requiresPractical: true, minAttendance: 100, minGrade: 70, certificateValidityMonths: 24, workloadMinutes: 480, promoPriceCents: null });
    expect(c.lessons.reduce((s, l) => s + l.durationMinutes, 0)).toBe(480);
    expect(c._count).toEqual({ questions: 60, enrollments: 0 });
    expect(c.exams).toHaveLength(1);
    expect(c.exams[0]).toMatchObject({ kind: "FINAL", status: "PUBLISHED", drawCount: 20, maxAttempts: 2, passingGrade: 70 });
    expect(c.exams[0]._count.questions).toBe(60);
    const asset = c.lessons.flatMap((l) => l.items).find((i) => i.type === "PDF")!.asset!;
    expect(asset.status).toBe("PROCESSING");
    expect(await storage.size(asset.storageKey)).toBe(Number(asset.sizeBytes));
  });

  it("não altera um curso que já existe", async () => {
    const target = await setup();
    const first = await importCoursePackage(nr35, target);
    await db.course.update({ where: { id: first.courseId }, data: { title: "Nome editado no painel" } });
    const again = await importCoursePackage(nr35, target);
    expect(again).toMatchObject({ created: false, courseId: first.courseId });
    expect((await db.course.findUniqueOrThrow({ where: { id: first.courseId } })).title).toBe("Nome editado no painel");
    expect(await db.course.count({ where: { companyId: target.companyId } })).toBe(1);
  });

  it("recusa responsável de outra empresa e não deixa nada pela metade", async () => {
    const a = await setup(), b = await setup();
    await expect(importCoursePackage(nr35, { companyId: a.companyId, ownerId: b.ownerId })).rejects.toThrow(/vínculo ativo/);
    expect(await db.course.count({ where: { companyId: a.companyId } })).toBe(0);
  });

  it("recusa pacote com gabarito ou carga horária errados", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "nexo-curso-"));
    try {
      await cp(nr35, dir, { recursive: true });
      const qs = JSON.parse(await readFile(path.join(dir, "questoes.json"), "utf8"));
      for (const o of qs[0].options) o.correct = false;
      await writeFile(path.join(dir, "questoes.json"), JSON.stringify(qs));
      await expect(readCoursePackage(dir)).rejects.toThrow(/gabarito/);
      const c = JSON.parse(await readFile(path.join(dir, "curso.json"), "utf8"));
      await writeFile(path.join(dir, "curso.json"), JSON.stringify({ ...c, cargaHoras: 9 }));
      await expect(readCoursePackage(dir)).rejects.toThrow(/carga horária/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
