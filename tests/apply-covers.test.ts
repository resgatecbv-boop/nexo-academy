import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { storage } from "@/lib/storage";
import { applyCovers, undoCovers } from "@/server/apply-covers";
import * as courses from "@/server/courses";
import { removeImage, uploadImage } from "@/server/sales-images";
import { makeCompany, makeUser, uid } from "./helpers";

const jpg = (n: number) => Buffer.from([0xff, 0xd8, 0xff, 0xe0, n]);
let dir: string;
beforeAll(async () => { dir = await mkdtemp(path.join(tmpdir(), "nexo-capas-")); await mkdir(`${dir}/capas`); await mkdir(`${dir}/banners`); });
afterAll(() => rm(dir, { recursive: true, force: true }));

describe("capas e banners dos cursos", () => {
  it("simula, coloca, não repete, desfaz e respeita a foto trocada no painel", async () => {
    const company = await makeCompany("Capas");
    const { ctx } = await makeUser({ companyId: company.id, roleKey: "company_admin" });
    const make = () => courses.createCourse(ctx, { title: `Curso ${uid()}`, code: `C-${uid().toUpperCase()}`, modality: "ONLINE", level: "INICIANTE", price: "0" });
    const [a, b, c] = [await make(), await make(), await make()];
    const row = (id: string) => db.course.findUniqueOrThrow({ where: { id } });
    await uploadImage(ctx, "curso", a.id, new File([new Uint8Array(jpg(9))], "a.jpg"));
    const before = (await row(a.id)).coverKey!;
    for (const s of [a.slug, b.slug]) { await writeFile(`${dir}/capas/${s}.jpg`, jpg(1)); await writeFile(`${dir}/banners/${s}.jpg`, jpg(2)); }
    await writeFile(`${dir}/capas/nao-existe.jpg`, jpg(1));

    const sim = await applyCovers(company.id, dir, false);
    expect(sim).toMatchObject({ unknown: ["nao-existe"], without: [c.title] });
    expect(sim.changed).toHaveLength(2);
    expect((await row(a.id)).coverKey).toBe(before);

    await applyCovers(company.id, dir, true);
    const now = await row(a.id);
    expect(await storage.get(now.coverKey!)).toEqual(jpg(1));
    expect(await storage.get(now.bannerKey!)).toEqual(jpg(2));
    expect(now.coverVersion).toBe(2);
    expect((await applyCovers(company.id, dir, true)).changed).toEqual([]);

    await uploadImage(ctx, "curso", b.id, new File([new Uint8Array(jpg(7))], "b.jpg"));
    const edited = (await row(b.id)).coverKey;
    expect(await undoCovers(company.id)).toBe(2);
    expect(await row(a.id)).toMatchObject({ coverKey: before, bannerKey: null });
    expect(await storage.get(before)).toEqual(jpg(9));
    expect(await row(b.id)).toMatchObject({ coverKey: edited, bannerKey: null });
    expect(await undoCovers(company.id)).toBe(0);
  });

  it("recusa pasta vazia e arquivo que não é imagem; o banner também troca pelo painel", async () => {
    const company = await makeCompany("Capas 2");
    const empty = await mkdtemp(path.join(tmpdir(), "nexo-capas-"));
    await expect(applyCovers(company.id, empty, true)).rejects.toThrow(/Nenhuma imagem/);
    await mkdir(`${empty}/capas`);
    await writeFile(`${empty}/capas/x.jpg`, "texto");
    await expect(applyCovers(company.id, empty, true)).rejects.toThrow(/não é uma imagem/);
    await rm(empty, { recursive: true });

    const { ctx } = await makeUser({ companyId: company.id, roleKey: "company_admin" });
    const c = await courses.createCourse(ctx, { title: `Curso ${uid()}`, code: `C-${uid().toUpperCase()}`, modality: "ONLINE", level: "INICIANTE", price: "0" });
    await uploadImage(ctx, "curso-banner", c.id, new File([new Uint8Array(jpg(3))], "b.jpg"));
    const key = (await db.course.findUniqueOrThrow({ where: { id: c.id } })).bannerKey!;
    expect(await storage.get(key)).toEqual(jpg(3));
    await removeImage(ctx, "curso-banner", c.id);
    expect(await storage.get(key)).toBeNull();
  });
});
