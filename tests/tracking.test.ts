import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import * as T from "@/server/tracking";
import { makeCompany, makeUser } from "./helpers";

describe("pixels de anúncios (Meta e Google)", () => {
  it("só aceita IDs no formato esperado", () => {
    expect(T.sanitizeTracking({ metaPixelId: " 123456789012345 ", googleTagId: "g-abc123xyz" })).toMatchObject({ metaPixelId: "123456789012345", googleTagId: "G-ABC123XYZ" });
    expect(T.sanitizeTracking({ metaPixelId: "123');alert(1)//", googleTagId: "G-1\"><script>" })).toEqual({ metaPixelId: null, googleTagId: null, googleAdsConversion: null });
    expect(T.sanitizeTracking({ googleTagId: "AW-1234567890" }).googleTagId).toBe("AW-1234567890");
    expect(T.sanitizeTracking({ googleAdsConversion: "AW-123456789/AbC_d-12" }).googleAdsConversion).toBe("AW-123456789/AbC_d-12");
    expect(T.sanitizeTracking({ googleAdsConversion: "AW-123/x');" }).googleAdsConversion).toBeNull();
    expect(T.sanitizeTracking(null)).toEqual({ metaPixelId: null, googleTagId: null, googleAdsConversion: null });
  });

  it("administrador salva e limpa os pixels; a página pública recebe só os IDs válidos", async () => {
    const company = await makeCompany();
    const { ctx: admin } = await makeUser({ companyId: company.id, roleKey: "company_admin" });
    expect(await T.trackingFor(company.id)).toEqual({ metaPixelId: null, googleTagId: null, googleAdsConversion: null });

    await expect(T.saveTrackingSettings(admin, { metaPixelId: "abc", googleTagId: "" })).rejects.toThrow();
    await expect(T.saveTrackingSettings(admin, { metaPixelId: "", googleTagId: "UA-123-1" })).rejects.toThrow();

    await expect(T.saveTrackingSettings(admin, { metaPixelId: "", googleTagId: "", googleAdsConversion: "AW-123456789" })).rejects.toThrow();
    await T.saveTrackingSettings(admin, { metaPixelId: "123456789012345", googleTagId: "g-abc123xyz", googleAdsConversion: "AW-123456789/AbCdEf" });
    const saved = { metaPixelId: "123456789012345", googleTagId: "G-ABC123XYZ", googleAdsConversion: "AW-123456789/AbCdEf" };
    expect(await T.trackingFor(company.id)).toEqual(saved);
    expect(await T.getTrackingSettings(admin)).toEqual(saved);
    expect(await db.auditLog.count({ where: { companyId: company.id, action: "company.tracking_updated" } })).toBe(1);

    await T.saveTrackingSettings(admin, { metaPixelId: "", googleTagId: "" });
    expect(await T.trackingFor(company.id)).toEqual({ metaPixelId: null, googleTagId: null, googleAdsConversion: null });
  });

  it("aluno não altera os pixels da empresa", async () => {
    const company = await makeCompany();
    const { ctx: student } = await makeUser({ companyId: company.id, roleKey: "student" });
    await expect(T.saveTrackingSettings(student, { metaPixelId: "123456789012345", googleTagId: "" })).rejects.toThrow();
    await expect(T.getTrackingSettings(student)).rejects.toThrow();
  });
});
