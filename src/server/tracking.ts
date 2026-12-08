import { z } from "zod";
import { db } from "@/lib/db";
import { audit } from "@/lib/audit";
import { assertCan, type AuthContext } from "@/lib/rbac/context";

/** Identificadores públicos de rastreamento de anúncios (não são segredos: aparecem no código da página). */
export type TrackingIds = { metaPixelId: string | null; googleTagId: string | null; googleAdsConversion: string | null };
const EMPTY: TrackingIds = { metaPixelId: null, googleTagId: null, googleAdsConversion: null };

const META_RE = /^\d{10,20}$/;
const GOOGLE_RE = /^(G|AW|GT|DC)-[A-Z0-9]{4,20}$/;
const ADS_CONVERSION_RE = /^AW-\d{4,20}\/[A-Za-z0-9_-]{4,40}$/;

/** Só devolve IDs no formato esperado, para que nada além de um ID chegue ao script da página. */
export function sanitizeTracking(c: Partial<TrackingIds> | null | undefined): TrackingIds {
  const meta = c?.metaPixelId?.trim() ?? "";
  const google = c?.googleTagId?.trim().toUpperCase() ?? "";
  const ads = c?.googleAdsConversion?.trim() ?? "";
  return {
    metaPixelId: META_RE.test(meta) ? meta : null,
    googleTagId: GOOGLE_RE.test(google) ? google : null,
    googleAdsConversion: ADS_CONVERSION_RE.test(ads) ? ads : null,
  };
}

export async function trackingFor(companyId: string | null | undefined): Promise<TrackingIds> {
  if (!companyId) return EMPTY;
  const c = await db.company.findUnique({ where: { id: companyId }, select: { metaPixelId: true, googleTagId: true, googleAdsConversion: true } });
  return sanitizeTracking(c);
}

export async function getTrackingSettings(ctx: AuthContext) {
  assertCan(ctx, "company.settings");
  const c = await db.company.findUniqueOrThrow({ where: { id: ctx.companyId! }, select: { metaPixelId: true, googleTagId: true, googleAdsConversion: true } });
  return { metaPixelId: c.metaPixelId ?? "", googleTagId: c.googleTagId ?? "", googleAdsConversion: c.googleAdsConversion ?? "" };
}

const schema = z.object({
  metaPixelId: z.string().trim().max(20).refine((v) => v === "" || META_RE.test(v), "O ID do pixel da Meta tem só números (ex.: 123456789012345)."),
  googleTagId: z.string().trim().toUpperCase().max(30).refine((v) => v === "" || GOOGLE_RE.test(v), "Use o ID da tag do Google, como G-ABC123XYZ ou AW-123456789."),
  googleAdsConversion: z.string().trim().max(70).optional().default("").refine((v) => v === "" || ADS_CONVERSION_RE.test(v), "Use o formato AW-123456789/rotulo, como aparece no Google Ads (ação de conversão › tag › send_to)."),
});

export async function saveTrackingSettings(ctx: AuthContext, input: unknown) {
  assertCan(ctx, "company.settings");
  const companyId = ctx.companyId!;
  const d = schema.parse(input);
  const data = { metaPixelId: d.metaPixelId || null, googleTagId: d.googleTagId || null, googleAdsConversion: d.googleAdsConversion || null };
  await db.company.update({ where: { id: companyId }, data });
  await audit({ action: "company.tracking_updated", companyId, actorUserId: ctx.userId, entityType: "company", entityId: companyId, metadata: data, ip: ctx.ip, userAgent: ctx.userAgent });
}
