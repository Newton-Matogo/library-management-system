/*
  Warnings:

  - A unique constraint covering the columns `[id,schoolId]` on the table `Fine` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "Fine" ADD COLUMN     "waivedAmount" DECIMAL(10,2) NOT NULL DEFAULT 0.00,
ADD COLUMN     "waivedAt" TIMESTAMP(3),
ADD COLUMN     "waivedById" UUID,
ADD COLUMN     "waiverReason" TEXT;

-- CreateTable
CREATE TABLE "FinePayment" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "fineId" UUID NOT NULL,
    "receivedById" UUID NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "reference" TEXT,
    "notes" TEXT,
    "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinePayment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FinePayment_schoolId_paidAt_idx" ON "FinePayment"("schoolId", "paidAt");

-- CreateIndex
CREATE INDEX "FinePayment_fineId_idx" ON "FinePayment"("fineId");

-- CreateIndex
CREATE INDEX "FinePayment_receivedById_idx" ON "FinePayment"("receivedById");

-- CreateIndex
CREATE INDEX "Fine_waivedById_idx" ON "Fine"("waivedById");

-- CreateIndex
CREATE UNIQUE INDEX "Fine_id_schoolId_key" ON "Fine"("id", "schoolId");

-- AddForeignKey
ALTER TABLE "Fine" ADD CONSTRAINT "Fine_waivedById_fkey" FOREIGN KEY ("waivedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinePayment" ADD CONSTRAINT "FinePayment_fineId_schoolId_fkey" FOREIGN KEY ("fineId", "schoolId") REFERENCES "Fine"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinePayment" ADD CONSTRAINT "FinePayment_receivedById_fkey" FOREIGN KEY ("receivedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
