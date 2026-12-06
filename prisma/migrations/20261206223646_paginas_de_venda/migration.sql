-- AlterTable
ALTER TABLE "Branding" ADD COLUMN     "offerEndsAt" TIMESTAMP(3),
ADD COLUMN     "offerLabel" TEXT NOT NULL DEFAULT 'Finaliza em',
ADD COLUMN     "salesBackground" TEXT NOT NULL DEFAULT '#0B0F0C',
ADD COLUMN     "salesHighlight" TEXT NOT NULL DEFAULT '#B8F34B',
ADD COLUMN     "salesWhatsapp" TEXT,
ADD COLUMN     "salesWhatsappText" TEXT;

-- AlterTable
ALTER TABLE "Course" ADD COLUMN     "coverKey" TEXT,
ADD COLUMN     "coverVersion" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "offerEndsAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "MentorProfile" ADD COLUMN     "coverKey" TEXT,
ADD COLUMN     "highlights" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "imageVersion" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "photoKey" TEXT;

-- AlterTable
ALTER TABLE "MentorshipGroup" ADD COLUMN     "coverKey" TEXT,
ADD COLUMN     "coverVersion" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "MentorshipPackage" ADD COLUMN     "coverKey" TEXT,
ADD COLUMN     "coverVersion" INTEGER NOT NULL DEFAULT 0;
