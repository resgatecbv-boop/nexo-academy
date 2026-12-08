import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as M from "@/server/mentorship/mentors";
import { removeImage, uploadImage, imageKey, imageUrl } from "@/server/sales-images";
import { salesConfig, updateSalesSettings } from "@/server/branding";
import { makeCompany, makeUser } from "./helpers";
import * as courses from "@/server/courses";
import { storage } from "@/lib/storage";

// JPEG mínimo (cabeçalho FF D8 FF) — o tipo é verificado pelo conteúdo.
const jpeg = () => new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1])], "foto.jpg", { type: "image/jpeg" });

async function setup() {
  const company = await makeCompany();
  const { ctx: admin } = await makeUser({ companyId: company.id, roleKey: "company_admin" });
  const { ctx: mentor } = await makeUser({ companyId: company.id, roleKey: "mentor" });
  const { ctx: outro } = await makeUser({ companyId: company.id, roleKey: "mentor" });
  const { ctx: aluno } = await makeUser({ companyId: company.id });
  const profile = await M.saveMyMentorProfile(mentor, { headline: "Segurança do trabalho", sessionMinutes: "60", bufferMinutes: "0", minNoticeHours: "0", cancelHours: "24", highlights: "NR-35: trabalho em altura\nNR-33: espaço confinado" });
  return { company, admin, mentor, outro, aluno, profile };
}

describe("fotos das páginas de venda", () => {
  it("o mentor envia e remove a própria foto; outros mentores e alunos não", async () => {
    const { mentor, outro, aluno, profile } = await setup();
    expect(profile.highlights).toEqual(["NR-35: trabalho em altura", "NR-33: espaço confinado"]);
    await uploadImage(mentor, "mentor-foto", profile.id, jpeg());
    const key = await imageKey("mentor-foto", profile.id);
    expect(key).toMatch(/imagens\/mentor-foto-/);
    const p = await db.mentorProfile.findUniqueOrThrow({ where: { id: profile.id } });
    expect(imageUrl("mentor-foto", p.id, p.photoKey, p.imageVersion)).toBe(`/api/imagens/mentor-foto/${p.id}?v=1`);
    await expect(uploadImage(outro, "mentor-capa", profile.id, jpeg())).rejects.toThrow(/próprio mentor/);
    await expect(uploadImage(aluno, "mentor-capa", profile.id, jpeg())).rejects.toThrow();
    await removeImage(mentor, "mentor-foto", profile.id);
    expect(await imageKey("mentor-foto", profile.id)).toBeNull();
  });

  it("recusa arquivo que não é imagem e empresa diferente", async () => {
    const { mentor, profile } = await setup();
    const svg = new File(["<svg onload=alert(1)>"], "x.jpg", { type: "image/jpeg" });
    await expect(uploadImage(mentor, "mentor-foto", profile.id, svg)).rejects.toThrow(/Formato/);
    const other = await setup();
    await expect(uploadImage(other.admin, "mentor-foto", profile.id, jpeg())).rejects.toThrow(/não encontrado/);
  });
});

describe("configuração das páginas de venda", () => {
  it("admin define WhatsApp, cores e contador no fuso da empresa", async () => {
    const { company, admin, mentor } = await setup();
    await updateSalesSettings(admin, { salesHighlight: "#B8F34B", salesBackground: "#0B0F0C", salesWhatsapp: "+55 (11) 99999-0000", salesWhatsappText: "Dúvida sobre {item}", offerEndsAt: "2030-01-10T18:00", offerLabel: "" });
    const cfg = await salesConfig(company.id);
    expect(cfg.whatsapp).toBe("5511999990000");
    expect(cfg.offerLabel).toBe("Finaliza em");
    expect(cfg.offerEndsAt?.toISOString()).toBe("2030-01-10T21:00:00.000Z");
    await expect(updateSalesSettings(admin, { salesHighlight: "#B8F34B", salesBackground: "#0B0F0C", salesWhatsapp: "123" })).rejects.toThrow();
    await expect(updateSalesSettings(mentor, { salesHighlight: "#B8F34B", salesBackground: "#0B0F0C" })).rejects.toThrow();
  });
});

describe("capa e prazo de oferta do curso", () => {
  it("lê o fim da oferta no fuso da empresa e a cópia do curso tem a própria capa", async () => {
    const company = await makeCompany();
    await db.company.update({ where: { id: company.id }, data: { timezone: "America/Sao_Paulo" } });
    const { ctx: admin } = await makeUser({ companyId: company.id, roleKey: "company_admin" });
    const c = (await courses.createCourse(admin, { title: "NR-35 Trabalho em altura", code: `NR${Date.now() % 100000}`, modality: "ONLINE", level: "INICIANTE", offerEndsAt: "2030-01-10T18:00" }))!;
    expect(c.offerEndsAt?.toISOString()).toBe("2030-01-10T21:00:00.000Z");

    await uploadImage(admin, "curso", c.id, jpeg());
    const copy = await courses.duplicateCourse(admin, c.id);
    const [a, b] = [await imageKey("curso", c.id), await imageKey("curso", copy.id)];
    expect(b).toBeTruthy();
    expect(b).not.toBe(a);
    await removeImage(admin, "curso", c.id);
    expect(await storage.get(b!)).not.toBeNull();
  });
});

describe("capa compartilhada por cópias antigas", () => {
  it("não apaga o arquivo enquanto outro curso ainda usa a mesma capa", async () => {
    const company = await makeCompany();
    const { ctx: admin } = await makeUser({ companyId: company.id, roleKey: "company_admin" });
    const mk = (n: string) => courses.createCourse(admin, { title: `Curso ${n}`, code: `SH${n}${Date.now() % 10000}`, modality: "ONLINE", level: "INICIANTE" });
    const a = (await mk("A"))!, b = (await mk("B"))!;
    await uploadImage(admin, "curso", a.id, jpeg());
    const key = (await imageKey("curso", a.id))!;
    await db.course.update({ where: { id: b.id }, data: { coverKey: key } }); // como uma cópia feita antes da correção
    await courses.deleteCourse(admin, a.id);
    expect(await storage.get(key)).not.toBeNull();
    await removeImage(admin, "curso", b.id);
    expect(await storage.get(key)).toBeNull();
  });
});

describe("ambiente de demonstração", () => {
  it("só libera simuladores em produção com DEMO_MODE=true", async () => {
    const { simulatorsAllowed } = await import("@/lib/demo");
    const env = process.env as Record<string, string | undefined>;
    const [node, demo] = [env.NODE_ENV, env.DEMO_MODE];
    try {
      env.NODE_ENV = "production"; delete env.DEMO_MODE;
      expect(simulatorsAllowed()).toBe(false);
      env.DEMO_MODE = "true";
      expect(simulatorsAllowed()).toBe(true);
    } finally { env.NODE_ENV = node; if (demo === undefined) delete env.DEMO_MODE; else env.DEMO_MODE = demo; }
  });
});
