import { certificateArea } from "@/lib/certificate-area";
import { describe, expect, it } from "vitest";
import { isValidCnpj, isValidCpf, maskCpf } from "@/lib/format";
import { contrastRatio, inkOn, readableOn } from "@/lib/color";
import { brandCss, brandInks } from "@/lib/theme";
import { localStorage, sniffImage } from "@/lib/storage";
import { decrypt, encrypt } from "@/lib/crypto";

describe("utilitários", () => {
  it("valida CPF e CNPJ pelos dígitos verificadores", () => {
    expect(isValidCpf("529.982.247-25")).toBe(true);
    expect(isValidCpf("111.111.111-11")).toBe(false);
    expect(isValidCpf("529.982.247-24")).toBe(false);
    expect(isValidCnpj("11.222.333/0001-81")).toBe(true);
    expect(isValidCnpj("11.222.333/0001-80")).toBe(false);
    expect(maskCpf("52998224725")).toBe("***.982.247-**");
  });

  it("escolhe texto legível sobre a cor da marca", () => {
    expect(readableOn("#FFFFFF")).toBe("#1F1A17");
    expect(readableOn("#1F1A17")).toBe("#FFFFFF");
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 0);
  });

  it("garante contraste quando a cor da marca é usada como letra", () => {
    for (const hex of ["#FF8A00", "#FFD60A", "#1D4ED8", "#B91C1C", "#000000", "#FFFFFF"]) {
      const ink = brandInks(hex);
      expect(contrastRatio(ink.light, "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(ink.dark, "#17181B")).toBeGreaterThanOrEqual(4.5);
    }
    expect(inkOn("#000000", "#FFFFFF")).toBe("#000000");
  });

  it("não injeta CSS arbitrário pela cor", () => {
    const css = brandCss({ primaryColor: "red;}body{display:none", secondaryColor: "#000000", accentColor: "#000000" });
    expect(css).not.toContain("display:none");
  });

  it("identifica imagens pelo conteúdo, não pela extensão", () => {
    expect(sniffImage(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))?.mime).toBe("image/png");
    expect(sniffImage(Buffer.from("<svg onload=alert(1)>"))).toBeNull();
  });

  it("bloqueia caminhos fora do armazenamento", async () => {
    await expect(localStorage.put("../../etc/x", Buffer.from("a"))).rejects.toThrow();
  });

  it("criptografa e detecta adulteração", () => {
    const enc = encrypt("segredo");
    expect(decrypt(enc)).toBe("segredo");
    const parts = enc.split(".");
    parts[2] = Buffer.from("xxxx").toString("base64url");
    expect(() => decrypt(parts.join("."))).toThrow();
  });
});

describe("área do curso no certificado", () => {
  it.each([
    ["NR-35 Trabalho em Altura, Formação", "altura"], ["NR-33 Trabalhador Autorizado", "confinado"], ["Brigada de Incêndio", "incendio"],
    ["NR-10 SEP", "eletricidade"], ["NR-12 Prensas e Similares", "maquinas"], ["NR-11 Operador de Empilhadeira", "cargas"],
    ["Segurança com Produtos Químicos", "quimicos"], ["NR-31 Segurança e saúde no trabalho rural", "rural"], ["NR-01 Gerenciamento de Riscos", "seguranca"], ["Curso qualquer", "seguranca"],
  ])("%s usa a foto %s", (title, photo) => expect(certificateArea(title).photo).toBe(photo));
});
