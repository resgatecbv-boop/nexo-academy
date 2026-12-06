import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { tlsAllowed } from "@/server/tls";

afterEach(() => { vi.unstubAllEnvs(); });

describe("certificados HTTPS sob demanda", () => {
  it("só autoriza domínios desta instalação", async () => {
    vi.stubEnv("APP_URL", "https://academia.exemplo.com.br");
    vi.stubEnv("PLATFORM_BASE_DOMAIN", "nexo.exemplo.com.br");
    const company = await db.company.create({ data: { slug: `tls-${Date.now()}`, name: "Empresa TLS" } });
    await db.companyDomain.create({ data: { companyId: company.id, domain: `cursos-${company.slug}.com.br`, token: "t", status: "VERIFIED", verifiedAt: new Date() } });
    await db.companyDomain.create({ data: { companyId: company.id, domain: `pendente-${company.slug}.com.br`, token: "t" } });

    expect(await tlsAllowed("academia.exemplo.com.br")).toBe(true);
    expect(await tlsAllowed(`cursos-${company.slug}.com.br`)).toBe(true);
    expect(await tlsAllowed(`pendente-${company.slug}.com.br`)).toBe(false);
    expect(await tlsAllowed(`${company.slug}.nexo.exemplo.com.br`)).toBe(true);
    expect(await tlsAllowed("inexistente.nexo.exemplo.com.br")).toBe(false);
    expect(await tlsAllowed("a.b.nexo.exemplo.com.br")).toBe(false);
    expect(await tlsAllowed("google.com")).toBe(false);
    expect(await tlsAllowed("")).toBe(false);

    await db.company.update({ where: { id: company.id }, data: { status: "SUSPENDED" } });
    expect(await tlsAllowed(`cursos-${company.slug}.com.br`)).toBe(false);
  });
});
