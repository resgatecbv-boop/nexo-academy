-- AlterTable
ALTER TABLE "CartItem" ADD COLUMN     "bumpOfCourseId" TEXT;

-- AlterTable
ALTER TABLE "Course" ADD COLUMN     "bumpCourseId" TEXT,
ADD COLUMN     "bumpPriceCents" INTEGER;

-- AddForeignKey
ALTER TABLE "Course" ADD CONSTRAINT "Course_bumpCourseId_fkey" FOREIGN KEY ("bumpCourseId") REFERENCES "Course"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CartItem" ADD CONSTRAINT "CartItem_bumpOfCourseId_fkey" FOREIGN KEY ("bumpOfCourseId") REFERENCES "Course"("id") ON DELETE SET NULL ON UPDATE CASCADE;

