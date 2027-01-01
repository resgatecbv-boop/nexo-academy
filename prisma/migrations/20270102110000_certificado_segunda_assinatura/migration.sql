-- Certificado novo: segunda assinatura e arte da Nexo Academy. Só acrescenta colunas.
ALTER TABLE "Certificate" ADD COLUMN "secondSignerName" TEXT, ADD COLUMN "secondSignerTitle" TEXT;
ALTER TABLE "CertificateSettings" ADD COLUMN "secondSignerName" TEXT, ADD COLUMN "secondSignerTitle" TEXT, ADD COLUMN "nexoArt" BOOLEAN NOT NULL DEFAULT false;
