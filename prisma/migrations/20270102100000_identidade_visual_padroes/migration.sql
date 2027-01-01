-- Cores padrão de empresas novas conforme a identidade visual aprovada. Não altera empresas já cadastradas.
ALTER TABLE "Branding" ALTER COLUMN "primaryColor" SET DEFAULT '#FF8A00';
ALTER TABLE "Branding" ALTER COLUMN "secondaryColor" SET DEFAULT '#0B0B0C';
ALTER TABLE "Branding" ALTER COLUMN "accentColor" SET DEFAULT '#FFC21A';
ALTER TABLE "Branding" ALTER COLUMN "salesHighlight" SET DEFAULT '#FF8A00';
ALTER TABLE "Branding" ALTER COLUMN "salesBackground" SET DEFAULT '#0B0B0C';
