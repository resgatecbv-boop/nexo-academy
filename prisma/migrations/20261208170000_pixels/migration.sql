-- Pixel do Facebook (Meta) e tag do Google (GA4 / Google Ads) por empresa.
ALTER TABLE "Company" ADD COLUMN "metaPixelId" TEXT;
ALTER TABLE "Company" ADD COLUMN "googleTagId" TEXT;
ALTER TABLE "Company" ADD COLUMN "googleAdsConversion" TEXT;
