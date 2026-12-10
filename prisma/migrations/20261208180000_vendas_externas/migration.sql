-- CreateEnum
CREATE TYPE "ExternalProvider" AS ENUM ('HOTMART', 'KIWIFY', 'EDUZZ');

-- CreateEnum
CREATE TYPE "ExternalSaleStatus" AS ENUM ('APPROVED', 'REVOKED', 'FAILED');

-- AlterEnum
ALTER TYPE "EnrollmentSource" ADD VALUE 'EXTERNAL';

-- CreateTable
CREATE TABLE "ExternalIntegration" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "provider" "ExternalProvider" NOT NULL,
    "webhookKey" TEXT NOT NULL,
    "secret" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExternalIntegration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExternalProductMap" (
    "id" TEXT NOT NULL,
    "integrationId" TEXT NOT NULL,
    "externalProductId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExternalProductMap_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExternalSale" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "provider" "ExternalProvider" NOT NULL,
    "transactionId" TEXT NOT NULL,
    "externalProductId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "userId" TEXT,
    "status" "ExternalSaleStatus" NOT NULL,
    "courseIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "error" TEXT,
    "lastEvent" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExternalSale_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ExternalIntegration_webhookKey_key" ON "ExternalIntegration"("webhookKey");

-- CreateIndex
CREATE UNIQUE INDEX "ExternalIntegration_companyId_provider_key" ON "ExternalIntegration"("companyId", "provider");

-- CreateIndex
CREATE UNIQUE INDEX "ExternalProductMap_integrationId_externalProductId_courseId_key" ON "ExternalProductMap"("integrationId", "externalProductId", "courseId");

-- CreateIndex
CREATE INDEX "ExternalSale_companyId_createdAt_idx" ON "ExternalSale"("companyId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ExternalSale_companyId_provider_transactionId_externalProdu_key" ON "ExternalSale"("companyId", "provider", "transactionId", "externalProductId");

-- AddForeignKey
ALTER TABLE "ExternalIntegration" ADD CONSTRAINT "ExternalIntegration_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExternalProductMap" ADD CONSTRAINT "ExternalProductMap_integrationId_fkey" FOREIGN KEY ("integrationId") REFERENCES "ExternalIntegration"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExternalProductMap" ADD CONSTRAINT "ExternalProductMap_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExternalSale" ADD CONSTRAINT "ExternalSale_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExternalSale" ADD CONSTRAINT "ExternalSale_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

