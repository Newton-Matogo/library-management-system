-- CreateEnum
CREATE TYPE "LostBookReportStatus" AS ENUM ('REPORTED', 'REPLACEMENT_PENDING', 'FINE_ASSESSED', 'RECOVERED', 'RESOLVED');

-- CreateEnum
CREATE TYPE "LostBookDecision" AS ENUM ('REPLACEMENT', 'FINE');

-- CreateEnum
CREATE TYPE "BookDamageReportStatus" AS ENUM ('REPORTED', 'ASSESSED', 'REPAIR_REQUIRED', 'REPLACEMENT_REQUIRED', 'FINE_ASSESSED', 'RESOLVED');

-- CreateEnum
CREATE TYPE "BookDamageDecision" AS ENUM ('REPAIR', 'REPLACEMENT', 'FINE', 'NO_CHARGE');

-- AlterTable
ALTER TABLE "Fine" ADD COLUMN     "damageReportId" UUID,
ADD COLUMN     "lostBookReportId" UUID,
ALTER COLUMN "loanId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "LostBookReport" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "bookCopyId" UUID NOT NULL,
    "loanId" UUID,
    "reportedById" UUID NOT NULL,
    "decision" "LostBookDecision",
    "status" "LostBookReportStatus" NOT NULL DEFAULT 'REPORTED',
    "description" TEXT,
    "notes" TEXT,
    "reportedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "replacementReceivedAt" TIMESTAMP(3),
    "recoveredAt" TIMESTAMP(3),
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LostBookReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BookDamageReport" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "bookCopyId" UUID NOT NULL,
    "loanId" UUID,
    "reportedById" UUID NOT NULL,
    "assessedById" UUID,
    "decision" "BookDamageDecision",
    "status" "BookDamageReportStatus" NOT NULL DEFAULT 'REPORTED',
    "description" TEXT NOT NULL,
    "assessmentNotes" TEXT,
    "assessedAmount" DECIMAL(10,2),
    "replacementRequired" BOOLEAN NOT NULL DEFAULT false,
    "reportedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "assessedAt" TIMESTAMP(3),
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BookDamageReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LostBookReport_schoolId_status_idx" ON "LostBookReport"("schoolId", "status");

-- CreateIndex
CREATE INDEX "LostBookReport_bookCopyId_idx" ON "LostBookReport"("bookCopyId");

-- CreateIndex
CREATE INDEX "LostBookReport_loanId_idx" ON "LostBookReport"("loanId");

-- CreateIndex
CREATE INDEX "LostBookReport_reportedById_idx" ON "LostBookReport"("reportedById");

-- CreateIndex
CREATE UNIQUE INDEX "LostBookReport_id_schoolId_key" ON "LostBookReport"("id", "schoolId");

-- CreateIndex
CREATE INDEX "BookDamageReport_schoolId_status_idx" ON "BookDamageReport"("schoolId", "status");

-- CreateIndex
CREATE INDEX "BookDamageReport_bookCopyId_idx" ON "BookDamageReport"("bookCopyId");

-- CreateIndex
CREATE INDEX "BookDamageReport_loanId_idx" ON "BookDamageReport"("loanId");

-- CreateIndex
CREATE INDEX "BookDamageReport_reportedById_idx" ON "BookDamageReport"("reportedById");

-- CreateIndex
CREATE INDEX "BookDamageReport_assessedById_idx" ON "BookDamageReport"("assessedById");

-- CreateIndex
CREATE UNIQUE INDEX "BookDamageReport_id_schoolId_key" ON "BookDamageReport"("id", "schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "Fine_lostBookReportId_schoolId_key" ON "Fine"("lostBookReportId", "schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "Fine_damageReportId_schoolId_key" ON "Fine"("damageReportId", "schoolId");

-- AddForeignKey
ALTER TABLE "LostBookReport" ADD CONSTRAINT "LostBookReport_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LostBookReport" ADD CONSTRAINT "LostBookReport_bookCopyId_schoolId_fkey" FOREIGN KEY ("bookCopyId", "schoolId") REFERENCES "BookCopy"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LostBookReport" ADD CONSTRAINT "LostBookReport_loanId_schoolId_fkey" FOREIGN KEY ("loanId", "schoolId") REFERENCES "Loan"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LostBookReport" ADD CONSTRAINT "LostBookReport_reportedById_schoolId_fkey" FOREIGN KEY ("reportedById", "schoolId") REFERENCES "User"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookDamageReport" ADD CONSTRAINT "BookDamageReport_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookDamageReport" ADD CONSTRAINT "BookDamageReport_bookCopyId_schoolId_fkey" FOREIGN KEY ("bookCopyId", "schoolId") REFERENCES "BookCopy"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookDamageReport" ADD CONSTRAINT "BookDamageReport_loanId_schoolId_fkey" FOREIGN KEY ("loanId", "schoolId") REFERENCES "Loan"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookDamageReport" ADD CONSTRAINT "BookDamageReport_reportedById_schoolId_fkey" FOREIGN KEY ("reportedById", "schoolId") REFERENCES "User"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookDamageReport" ADD CONSTRAINT "BookDamageReport_assessedById_schoolId_fkey" FOREIGN KEY ("assessedById", "schoolId") REFERENCES "User"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Fine" ADD CONSTRAINT "Fine_lostBookReportId_schoolId_fkey" FOREIGN KEY ("lostBookReportId", "schoolId") REFERENCES "LostBookReport"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Fine" ADD CONSTRAINT "Fine_damageReportId_schoolId_fkey" FOREIGN KEY ("damageReportId", "schoolId") REFERENCES "BookDamageReport"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Enforce exactly one valid source for every fine.
ALTER TABLE "Fine"
ADD CONSTRAINT "Fine_exactly_one_source_check"
CHECK (
    (
        "type" = 'OVERDUE'
        AND "loanId" IS NOT NULL
        AND "lostBookReportId" IS NULL
        AND "damageReportId" IS NULL
    )
    OR
    (
        "type" = 'LOST_BOOK'
        AND "loanId" IS NULL
        AND "lostBookReportId" IS NOT NULL
        AND "damageReportId" IS NULL
    )
    OR
    (
        "type" = 'DAMAGED_BOOK'
        AND "loanId" IS NULL
        AND "lostBookReportId" IS NULL
        AND "damageReportId" IS NOT NULL
    )
);