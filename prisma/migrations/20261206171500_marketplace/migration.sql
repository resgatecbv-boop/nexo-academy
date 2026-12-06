-- CreateEnum
CREATE TYPE "PartnerStatus" AS ENUM ('PENDING', 'APPROVED', 'SUSPENDED', 'REJECTED');

-- CreateEnum
CREATE TYPE "PayoutAccountStatus" AS ENUM ('NOT_CONNECTED', 'PENDING', 'ACTIVE');

-- CreateEnum
CREATE TYPE "FeePolicy" AS ENUM ('PROPORTIONAL', 'PLATFORM', 'SELLER');

-- CreateEnum
CREATE TYPE "CommissionRole" AS ENUM ('SELLER', 'COPRODUCER', 'AFFILIATE', 'PLATFORM');

-- CreateEnum
CREATE TYPE "CommissionStatus" AS ENUM ('PENDING', 'AVAILABLE', 'PAID', 'REVERSED');

-- CreateEnum
CREATE TYPE "PayoutStatus" AS ENUM ('REQUESTED', 'PROCESSING', 'PAID', 'FAILED', 'CANCELLED');

-- AlterTable
ALTER TABLE "Course" ADD COLUMN     "affiliateBp" INTEGER,
ADD COLUMN     "sellerId" TEXT;

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "affiliateId" TEXT,
ADD COLUMN     "affiliateNote" TEXT,
ADD COLUMN     "feeCents" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "Partner" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tradeName" TEXT NOT NULL,
    "documentType" TEXT NOT NULL,
    "documentEnc" TEXT NOT NULL,
    "documentLast4" TEXT NOT NULL,
    "phone" TEXT,
    "area" TEXT,
    "bio" TEXT,
    "sellerStatus" "PartnerStatus",
    "sellerShareBp" INTEGER,
    "affiliateStatus" "PartnerStatus",
    "affiliateCode" TEXT,
    "statusNote" TEXT,
    "payoutProvider" TEXT,
    "payoutAccountId" TEXT,
    "payoutStatus" "PayoutAccountStatus" NOT NULL DEFAULT 'NOT_CONNECTED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Partner_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CourseCoproducer" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "shareBp" INTEGER NOT NULL,

    CONSTRAINT "CourseCoproducer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketplaceSettings" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "platformShareBp" INTEGER NOT NULL DEFAULT 1500,
    "feePolicy" "FeePolicy" NOT NULL DEFAULT 'PROPORTIONAL',
    "releaseDays" INTEGER NOT NULL DEFAULT 14,
    "affiliateCookieDays" INTEGER NOT NULL DEFAULT 30,
    "minPayoutCents" INTEGER NOT NULL DEFAULT 5000,
    "sellersEnabled" BOOLEAN NOT NULL DEFAULT false,
    "affiliatesEnabled" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketplaceSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AffiliateClick" (
    "id" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "courseId" TEXT,
    "visitorHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AffiliateClick_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Commission" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "orderItemId" TEXT,
    "role" "CommissionRole" NOT NULL,
    "partnerId" TEXT,
    "baseCents" INTEGER NOT NULL,
    "feeCents" INTEGER NOT NULL DEFAULT 0,
    "shareBp" INTEGER NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "status" "CommissionStatus" NOT NULL DEFAULT 'PENDING',
    "availableAt" TIMESTAMP(3) NOT NULL,
    "adjustsId" TEXT,
    "payoutId" TEXT,
    "reversedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Commission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payout" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "status" "PayoutStatus" NOT NULL DEFAULT 'REQUESTED',
    "method" TEXT,
    "provider" TEXT,
    "transferRef" TEXT,
    "failureReason" TEXT,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),
    "processedById" TEXT,

    CONSTRAINT "Payout_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Partner_companyId_userId_key" ON "Partner"("companyId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "Partner_companyId_affiliateCode_key" ON "Partner"("companyId", "affiliateCode");

-- CreateIndex
CREATE UNIQUE INDEX "CourseCoproducer_courseId_partnerId_key" ON "CourseCoproducer"("courseId", "partnerId");

-- CreateIndex
CREATE UNIQUE INDEX "MarketplaceSettings_companyId_key" ON "MarketplaceSettings"("companyId");

-- CreateIndex
CREATE INDEX "AffiliateClick_partnerId_createdAt_idx" ON "AffiliateClick"("partnerId", "createdAt");

-- CreateIndex
CREATE INDEX "AffiliateClick_partnerId_visitorHash_createdAt_idx" ON "AffiliateClick"("partnerId", "visitorHash", "createdAt");

-- CreateIndex
CREATE INDEX "Commission_companyId_role_status_idx" ON "Commission"("companyId", "role", "status");

-- CreateIndex
CREATE INDEX "Commission_partnerId_status_idx" ON "Commission"("partnerId", "status");

-- CreateIndex
CREATE INDEX "Commission_orderId_idx" ON "Commission"("orderId");

-- CreateIndex
CREATE INDEX "Payout_companyId_status_idx" ON "Payout"("companyId", "status");

-- CreateIndex
CREATE INDEX "Payout_partnerId_idx" ON "Payout"("partnerId");

-- AddForeignKey
ALTER TABLE "Course" ADD CONSTRAINT "Course_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "Partner"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_affiliateId_fkey" FOREIGN KEY ("affiliateId") REFERENCES "Partner"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Partner" ADD CONSTRAINT "Partner_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Partner" ADD CONSTRAINT "Partner_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourseCoproducer" ADD CONSTRAINT "CourseCoproducer_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CourseCoproducer" ADD CONSTRAINT "CourseCoproducer_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "Partner"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketplaceSettings" ADD CONSTRAINT "MarketplaceSettings_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AffiliateClick" ADD CONSTRAINT "AffiliateClick_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "Partner"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AffiliateClick" ADD CONSTRAINT "AffiliateClick_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Commission" ADD CONSTRAINT "Commission_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Commission" ADD CONSTRAINT "Commission_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Commission" ADD CONSTRAINT "Commission_orderItemId_fkey" FOREIGN KEY ("orderItemId") REFERENCES "OrderItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Commission" ADD CONSTRAINT "Commission_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "Partner"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Commission" ADD CONSTRAINT "Commission_payoutId_fkey" FOREIGN KEY ("payoutId") REFERENCES "Payout"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payout" ADD CONSTRAINT "Payout_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payout" ADD CONSTRAINT "Payout_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "Partner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Integridade: percentuais entre 0 e 100% e afiliado com código.
ALTER TABLE "MarketplaceSettings" ADD CONSTRAINT "MarketplaceSettings_share_range" CHECK ("platformShareBp" BETWEEN 0 AND 10000);
ALTER TABLE "Partner" ADD CONSTRAINT "Partner_share_range" CHECK ("sellerShareBp" IS NULL OR "sellerShareBp" BETWEEN 0 AND 10000);
ALTER TABLE "CourseCoproducer" ADD CONSTRAINT "CourseCoproducer_share_range" CHECK ("shareBp" BETWEEN 1 AND 10000);
ALTER TABLE "Course" ADD CONSTRAINT "Course_affiliate_range" CHECK ("affiliateBp" IS NULL OR "affiliateBp" BETWEEN 0 AND 10000);
-- Um mesmo lançamento original não gera dois ajustes.
CREATE UNIQUE INDEX "Commission_adjusts_unique" ON "Commission"("adjustsId") WHERE "adjustsId" IS NOT NULL;
