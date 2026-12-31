-- Preço: vazio (NULL) = a definir; 0 = gratuito (escolha explícita).
ALTER TABLE "Course" ALTER COLUMN "priceCents" DROP DEFAULT, ALTER COLUMN "priceCents" DROP NOT NULL;
-- Em rascunhos não dá para saber se o zero foi escolha ou campo em branco: voltam para "a definir".
-- Cursos publicados ou arquivados continuam como estavam.
UPDATE "Course" SET "priceCents" = NULL WHERE "status" = 'DRAFT' AND "priceCents" = 0 AND "promoPriceCents" IS NULL;

-- Aprovação antes de publicar
ALTER TABLE "Course"
  ADD COLUMN "reviewRequestedAt" TIMESTAMP(3),
  ADD COLUMN "reviewRequestedById" TEXT,
  ADD COLUMN "reviewNote" TEXT,
  ADD COLUMN "approvedAt" TIMESTAMP(3),
  ADD COLUMN "approvedById" TEXT;
-- Quem já gerencia todos os cursos continua podendo publicar (inclui cargos personalizados).
UPDATE "Role" SET "permissions" = array_append("permissions", 'courses.approve')
  WHERE 'courses.manage_all' = ANY("permissions") AND NOT ('courses.approve' = ANY("permissions"));

-- Nova edição de um curso já concluído: a matrícula antiga é arquivada (archiveKey = id) e a atual tem archiveKey vazio.
ALTER TABLE "Enrollment"
  ADD COLUMN "edition" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "archiveKey" TEXT NOT NULL DEFAULT '';
DROP INDEX "Enrollment_userId_courseId_key";
CREATE UNIQUE INDEX "Enrollment_userId_courseId_archiveKey_key" ON "Enrollment"("userId", "courseId", "archiveKey");

-- Frequência registrada por instrutor
CREATE TABLE "AttendanceRecord" (
    "id" TEXT NOT NULL,
    "enrollmentId" TEXT NOT NULL,
    "recordedById" TEXT NOT NULL,
    "percent" INTEGER NOT NULL,
    "location" TEXT,
    "notes" TEXT,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AttendanceRecord_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AttendanceRecord_enrollmentId_idx" ON "AttendanceRecord"("enrollmentId");
ALTER TABLE "AttendanceRecord" ADD CONSTRAINT "AttendanceRecord_enrollmentId_fkey" FOREIGN KEY ("enrollmentId") REFERENCES "Enrollment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AttendanceRecord" ADD CONSTRAINT "AttendanceRecord_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Cópia das questões dentro de cada tentativa: editar a questão não muda provas já iniciadas.
ALTER TABLE "ExamAttempt" ADD COLUMN "snapshot" JSONB;
UPDATE "ExamAttempt" a SET "snapshot" = s.data
FROM (
  SELECT t."id", jsonb_agg(jsonb_build_object(
      'id', q."id", 'type', q."type", 'statement', q."statement", 'explanation', q."explanation",
      'points', COALESCE(eq."points", 1),
      'options', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', o."id", 'text', o."text", 'correct', o."correct") ORDER BY o."position") FROM "QuestionOption" o WHERE o."questionId" = q."id"), '[]'::jsonb)
    ) ORDER BY u.n) AS data
  FROM "ExamAttempt" t
  CROSS JOIN LATERAL unnest(t."questionIds") WITH ORDINALITY AS u(qid, n)
  JOIN "Question" q ON q."id" = u.qid
  LEFT JOIN "ExamQuestion" eq ON eq."examId" = t."examId" AND eq."questionId" = q."id"
  GROUP BY t."id"
) s WHERE s."id" = a."id";
