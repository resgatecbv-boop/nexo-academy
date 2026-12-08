import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { parseEmbedUrl } from "@/lib/embed";
import * as V from "@/server/video-protection";
import { makeCompany, makeUser } from "./helpers";

const PANDA = "https://player-vz-82493b0a-26d.tv.pandavideo.com.br/embed/?v=3F1E2D3C-4B5A-4978-8695-A4B3C2D1E0F9";

function decode(token: string, secret: string) {
  const [h, b, sig] = token.split(".");
  expect(createHmac("sha256", secret).update(`${h}.${b}`).digest("base64url")).toBe(sig);
  return { header: JSON.parse(Buffer.from(h, "base64url").toString()), body: JSON.parse(Buffer.from(b, "base64url").toString()) };
}

describe("vídeo protegido (Panda Vídeo)", () => {
  it("reconhece o link do player do Panda e recusa endereços parecidos", () => {
    const e = parseEmbedUrl(PANDA)!;
    expect(e.provider).toBe("panda");
    expect(e.embed).toBe("https://player-vz-82493b0a-26d.tv.pandavideo.com.br/embed/?v=3f1e2d3c-4b5a-4978-8695-a4b3c2d1e0f9");
    expect(parseEmbedUrl(PANDA.replace("https:", "http:"))).toBeNull();
    expect(parseEmbedUrl("https://player-vz-82493b0a-26d.tv.pandavideo.com.br.evil.com/embed/?v=3f1e2d3c-4b5a-4978-8695-a4b3c2d1e0f9")).toBeNull();
    expect(parseEmbedUrl("https://player-vz-82493b0a-26d.tv.pandavideo.com.br/embed/?v=nao-e-uuid")).toBeNull();
    expect(parseEmbedUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ")?.provider).toBe("youtube");
  });

  it("assina a marca d'água com nome, e-mail, grupo e validade", () => {
    const t = V.watermarkToken("grupo-123", "segredo", { name: "Ana Souza", email: "ana@teste.com.br" }, 1_800_000_000_000);
    const { header, body } = decode(t, "segredo");
    expect(header).toEqual({ alg: "HS256", typ: "JWT" });
    expect(body).toMatchObject({ drm_group_id: "grupo-123", string1: "Licenciado para", string2: "Ana Souza", string3: "ana@teste.com.br", iat: 1_800_000_000 });
    expect(body.exp - body.iat).toBe(V.WATERMARK_TTL_SECONDS);
  });

  it("aplica a marca d'água só ao Panda e só com o DRM configurado; a chave fica cifrada", async () => {
    const company = await makeCompany();
    const { ctx: admin } = await makeUser({ companyId: company.id, roleKey: "company_admin" });
    const viewer = { name: "Aluno Teste", email: "aluno@teste.com.br" };
    expect(await V.embedForViewer(company.id, PANDA, viewer)).not.toContain("watermark=");

    await V.saveVideoSettings(admin, { groupId: "grupo-abc", secret: "chave-super-secreta" });
    const saved = await db.company.findUniqueOrThrow({ where: { id: company.id } });
    expect(saved.videoDrmSecret).not.toContain("chave-super-secreta");
    expect(await V.getVideoSettings(admin)).toEqual({ groupId: "grupo-abc", hasSecret: true });

    const url = new URL((await V.embedForViewer(company.id, PANDA, viewer))!);
    const { body } = decode(url.searchParams.get("watermark")!, "chave-super-secreta");
    expect(body).toMatchObject({ drm_group_id: "grupo-abc", string2: "Aluno Teste", string3: "aluno@teste.com.br" });
    expect(await V.embedForViewer(company.id, "https://vimeo.com/123456789", viewer)).toBe("https://player.vimeo.com/video/123456789");

    // Chave em branco mantém a atual; desligar apaga os dois campos.
    await V.saveVideoSettings(admin, { groupId: "grupo-novo", secret: "" });
    expect((await V.embedForViewer(company.id, PANDA, viewer))).toContain("watermark=");
    await V.saveVideoSettings(admin, { remove: "1", groupId: "" });
    expect(await V.getVideoSettings(admin)).toEqual({ groupId: "", hasSecret: false });
    expect(await db.auditLog.count({ where: { action: "company.video_drm_updated", companyId: company.id } })).toBe(3);
  });

  it("aluno não vê nem altera a configuração", async () => {
    const company = await makeCompany();
    const { ctx: aluno } = await makeUser({ companyId: company.id });
    await expect(V.getVideoSettings(aluno)).rejects.toThrow();
    await expect(V.saveVideoSettings(aluno, { groupId: "x", secret: "y" })).rejects.toThrow();
  });

  it("exige grupo e chave na primeira configuração", async () => {
    const company = await makeCompany();
    const { ctx: admin } = await makeUser({ companyId: company.id, roleKey: "company_admin" });
    await expect(V.saveVideoSettings(admin, { groupId: "grupo", secret: "" })).rejects.toThrow(/chave secreta/);
    await expect(V.saveVideoSettings(admin, { groupId: "", secret: "abc" })).rejects.toThrow(/ID do grupo/);
  });
});
