-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('PLATFORM_SUPER_ADMIN', 'SCHOOL_ADMIN', 'LIBRARIAN', 'TEACHER', 'STUDENT');

-- CreateEnum
CREATE TYPE "SchoolStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'INACTIVE');

-- CreateEnum
CREATE TYPE "BookCopyStatus" AS ENUM ('AVAILABLE', 'BORROWED', 'LOST', 'DAMAGED', 'UNDER_MAINTENANCE');

-- CreateEnum
CREATE TYPE "BorrowRequestStatus" AS ENUM ('PENDING', 'WAITLISTED', 'APPROVED', 'REJECTED', 'CANCELLED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "LoanStatus" AS ENUM ('ACTIVE', 'OVERDUE', 'RETURNED', 'LOST');

-- CreateEnum
CREATE TYPE "WaitlistStatus" AS ENUM ('WAITING', 'NOTIFIED', 'FULFILLED', 'CANCELLED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "FineType" AS ENUM ('OVERDUE', 'LOST_BOOK', 'DAMAGED_BOOK');

-- CreateEnum
CREATE TYPE "FineStatus" AS ENUM ('UNPAID', 'PARTIALLY_PAID', 'PAID', 'WAIVED');

-- CreateEnum
CREATE TYPE "LostBookPolicy" AS ENUM ('REPLACEMENT_REQUIRED', 'REPLACEMENT_OR_FINE', 'FIXED_FINE');

-- CreateEnum
CREATE TYPE "DamagedBookPolicy" AS ENUM ('LIBRARIAN_ASSESSES', 'FIXED_FINE', 'REPLACEMENT_REQUIRED');

-- CreateTable
CREATE TABLE "School" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "status" "SchoolStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "School_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Library" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "address" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Library_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "schoolId" UUID,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "UserRole" NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LibraryAssignment" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "libraryId" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LibraryAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Genre" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Genre_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BookGenre" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "bookId" UUID NOT NULL,
    "genreId" UUID NOT NULL,

    CONSTRAINT "BookGenre_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Book" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "author" TEXT NOT NULL,
    "isbn" TEXT,
    "publisher" TEXT,
    "description" TEXT,
    "coverImage" TEXT,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Book_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BookCopy" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "bookId" UUID NOT NULL,
    "libraryId" UUID NOT NULL,
    "barcode" TEXT NOT NULL,
    "status" "BookCopyStatus" NOT NULL DEFAULT 'AVAILABLE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BookCopy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SchoolLibraryPolicy" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "maxActiveLoans" INTEGER NOT NULL DEFAULT 3,
    "loanPeriodDays" INTEGER NOT NULL DEFAULT 14,
    "finePerDay" DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    "gracePeriodDays" INTEGER NOT NULL DEFAULT 0,
    "blockBorrowingWhenOverdue" BOOLEAN NOT NULL DEFAULT true,
    "lostBookPolicy" "LostBookPolicy" NOT NULL DEFAULT 'REPLACEMENT_REQUIRED',
    "damagedBookPolicy" "DamagedBookPolicy" NOT NULL DEFAULT 'LIBRARIAN_ASSESSES',
    "lostBookFixedFine" DECIMAL(10,2),
    "damagedBookFixedFine" DECIMAL(10,2),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SchoolLibraryPolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BorrowRequest" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "bookId" UUID NOT NULL,
    "libraryId" UUID NOT NULL,
    "status" "BorrowRequestStatus" NOT NULL DEFAULT 'PENDING',
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMP(3),
    "reviewedById" UUID,
    "rejectionReason" TEXT,

    CONSTRAINT "BorrowRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WaitlistEntry" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "bookId" UUID NOT NULL,
    "libraryId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "status" "WaitlistStatus" NOT NULL DEFAULT 'WAITING',
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notifiedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "borrowRequestId" UUID,

    CONSTRAINT "WaitlistEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Loan" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "bookCopyId" UUID NOT NULL,
    "borrowRequestId" UUID,
    "issuedById" UUID NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "returnedAt" TIMESTAMP(3),
    "status" "LoanStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Loan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Fine" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "loanId" UUID NOT NULL,
    "type" "FineType" NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "amountPaid" DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    "status" "FineStatus" NOT NULL DEFAULT 'UNPAID',
    "description" TEXT,
    "assessedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Fine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "School_slug_key" ON "School"("slug");

-- CreateIndex
CREATE INDEX "Library_schoolId_idx" ON "Library"("schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "Library_schoolId_code_key" ON "Library"("schoolId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "Library_id_schoolId_key" ON "Library"("id", "schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_schoolId_idx" ON "User"("schoolId");

-- CreateIndex
CREATE INDEX "User_role_idx" ON "User"("role");

-- CreateIndex
CREATE UNIQUE INDEX "User_id_schoolId_key" ON "User"("id", "schoolId");

-- CreateIndex
CREATE INDEX "LibraryAssignment_libraryId_idx" ON "LibraryAssignment"("libraryId");

-- CreateIndex
CREATE INDEX "LibraryAssignment_schoolId_idx" ON "LibraryAssignment"("schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "LibraryAssignment_userId_libraryId_key" ON "LibraryAssignment"("userId", "libraryId");

-- CreateIndex
CREATE INDEX "Genre_schoolId_idx" ON "Genre"("schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "Genre_schoolId_name_key" ON "Genre"("schoolId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Genre_id_schoolId_key" ON "Genre"("id", "schoolId");

-- CreateIndex
CREATE INDEX "BookGenre_schoolId_idx" ON "BookGenre"("schoolId");

-- CreateIndex
CREATE INDEX "BookGenre_genreId_idx" ON "BookGenre"("genreId");

-- CreateIndex
CREATE UNIQUE INDEX "BookGenre_bookId_genreId_key" ON "BookGenre"("bookId", "genreId");

-- CreateIndex
CREATE INDEX "Book_schoolId_idx" ON "Book"("schoolId");

-- CreateIndex
CREATE INDEX "Book_title_idx" ON "Book"("title");

-- CreateIndex
CREATE INDEX "Book_author_idx" ON "Book"("author");

-- CreateIndex
CREATE UNIQUE INDEX "Book_id_schoolId_key" ON "Book"("id", "schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "Book_schoolId_isbn_key" ON "Book"("schoolId", "isbn");

-- CreateIndex
CREATE INDEX "BookCopy_bookId_libraryId_idx" ON "BookCopy"("bookId", "libraryId");

-- CreateIndex
CREATE INDEX "BookCopy_schoolId_status_idx" ON "BookCopy"("schoolId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "BookCopy_schoolId_barcode_key" ON "BookCopy"("schoolId", "barcode");

-- CreateIndex
CREATE UNIQUE INDEX "BookCopy_id_schoolId_key" ON "BookCopy"("id", "schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "SchoolLibraryPolicy_schoolId_key" ON "SchoolLibraryPolicy"("schoolId");

-- CreateIndex
CREATE INDEX "BorrowRequest_schoolId_status_idx" ON "BorrowRequest"("schoolId", "status");

-- CreateIndex
CREATE INDEX "BorrowRequest_studentId_requestedAt_idx" ON "BorrowRequest"("studentId", "requestedAt");

-- CreateIndex
CREATE INDEX "BorrowRequest_bookId_libraryId_idx" ON "BorrowRequest"("bookId", "libraryId");

-- CreateIndex
CREATE UNIQUE INDEX "BorrowRequest_id_schoolId_key" ON "BorrowRequest"("id", "schoolId");

-- CreateIndex
CREATE INDEX "WaitlistEntry_schoolId_libraryId_bookId_status_position_idx" ON "WaitlistEntry"("schoolId", "libraryId", "bookId", "status", "position");

-- CreateIndex
CREATE INDEX "WaitlistEntry_studentId_status_idx" ON "WaitlistEntry"("studentId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "WaitlistEntry_schoolId_libraryId_bookId_position_key" ON "WaitlistEntry"("schoolId", "libraryId", "bookId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "WaitlistEntry_borrowRequestId_schoolId_key" ON "WaitlistEntry"("borrowRequestId", "schoolId");

-- CreateIndex
CREATE INDEX "Loan_schoolId_status_idx" ON "Loan"("schoolId", "status");

-- CreateIndex
CREATE INDEX "Loan_studentId_status_idx" ON "Loan"("studentId", "status");

-- CreateIndex
CREATE INDEX "Loan_bookCopyId_status_idx" ON "Loan"("bookCopyId", "status");

-- CreateIndex
CREATE INDEX "Loan_dueAt_status_idx" ON "Loan"("dueAt", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Loan_borrowRequestId_schoolId_key" ON "Loan"("borrowRequestId", "schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "Loan_id_schoolId_key" ON "Loan"("id", "schoolId");

-- CreateIndex
CREATE INDEX "Fine_schoolId_status_idx" ON "Fine"("schoolId", "status");

-- CreateIndex
CREATE INDEX "Fine_loanId_idx" ON "Fine"("loanId");

-- AddForeignKey
ALTER TABLE "Library" ADD CONSTRAINT "Library_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LibraryAssignment" ADD CONSTRAINT "LibraryAssignment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LibraryAssignment" ADD CONSTRAINT "LibraryAssignment_libraryId_schoolId_fkey" FOREIGN KEY ("libraryId", "schoolId") REFERENCES "Library"("id", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Genre" ADD CONSTRAINT "Genre_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookGenre" ADD CONSTRAINT "BookGenre_bookId_schoolId_fkey" FOREIGN KEY ("bookId", "schoolId") REFERENCES "Book"("id", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookGenre" ADD CONSTRAINT "BookGenre_genreId_schoolId_fkey" FOREIGN KEY ("genreId", "schoolId") REFERENCES "Genre"("id", "schoolId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Book" ADD CONSTRAINT "Book_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookCopy" ADD CONSTRAINT "BookCopy_bookId_schoolId_fkey" FOREIGN KEY ("bookId", "schoolId") REFERENCES "Book"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookCopy" ADD CONSTRAINT "BookCopy_libraryId_schoolId_fkey" FOREIGN KEY ("libraryId", "schoolId") REFERENCES "Library"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SchoolLibraryPolicy" ADD CONSTRAINT "SchoolLibraryPolicy_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BorrowRequest" ADD CONSTRAINT "BorrowRequest_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BorrowRequest" ADD CONSTRAINT "BorrowRequest_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BorrowRequest" ADD CONSTRAINT "BorrowRequest_bookId_schoolId_fkey" FOREIGN KEY ("bookId", "schoolId") REFERENCES "Book"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BorrowRequest" ADD CONSTRAINT "BorrowRequest_libraryId_schoolId_fkey" FOREIGN KEY ("libraryId", "schoolId") REFERENCES "Library"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WaitlistEntry" ADD CONSTRAINT "WaitlistEntry_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WaitlistEntry" ADD CONSTRAINT "WaitlistEntry_bookId_schoolId_fkey" FOREIGN KEY ("bookId", "schoolId") REFERENCES "Book"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WaitlistEntry" ADD CONSTRAINT "WaitlistEntry_libraryId_schoolId_fkey" FOREIGN KEY ("libraryId", "schoolId") REFERENCES "Library"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WaitlistEntry" ADD CONSTRAINT "WaitlistEntry_borrowRequestId_schoolId_fkey" FOREIGN KEY ("borrowRequestId", "schoolId") REFERENCES "BorrowRequest"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Loan" ADD CONSTRAINT "Loan_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Loan" ADD CONSTRAINT "Loan_issuedById_fkey" FOREIGN KEY ("issuedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Loan" ADD CONSTRAINT "Loan_bookCopyId_schoolId_fkey" FOREIGN KEY ("bookCopyId", "schoolId") REFERENCES "BookCopy"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Loan" ADD CONSTRAINT "Loan_borrowRequestId_schoolId_fkey" FOREIGN KEY ("borrowRequestId", "schoolId") REFERENCES "BorrowRequest"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Fine" ADD CONSTRAINT "Fine_loanId_schoolId_fkey" FOREIGN KEY ("loanId", "schoolId") REFERENCES "Loan"("id", "schoolId") ON DELETE RESTRICT ON UPDATE CASCADE;


-- =========================================================
-- 1. Enforce the relationship between user roles and schools
-- =========================================================

ALTER TABLE "User"
ADD CONSTRAINT "User_role_school_check"
CHECK (
  (
    "role" = 'PLATFORM_SUPER_ADMIN'
    AND "schoolId" IS NULL
  )
  OR
  (
    "role" <> 'PLATFORM_SUPER_ADMIN'
    AND "schoolId" IS NOT NULL
  )
);


-- =========================================================
-- 2. Enforce school isolation for user relationships
-- =========================================================

ALTER TABLE "LibraryAssignment"
ADD CONSTRAINT "LibraryAssignment_user_school_fkey"
FOREIGN KEY ("userId", "schoolId")
REFERENCES "User" ("id", "schoolId")
ON DELETE CASCADE
ON UPDATE CASCADE;

ALTER TABLE "BorrowRequest"
ADD CONSTRAINT "BorrowRequest_student_school_fkey"
FOREIGN KEY ("studentId", "schoolId")
REFERENCES "User" ("id", "schoolId")
ON DELETE RESTRICT
ON UPDATE CASCADE;

ALTER TABLE "BorrowRequest"
ADD CONSTRAINT "BorrowRequest_reviewer_school_fkey"
FOREIGN KEY ("reviewedById", "schoolId")
REFERENCES "User" ("id", "schoolId")
ON DELETE RESTRICT
ON UPDATE CASCADE;

ALTER TABLE "WaitlistEntry"
ADD CONSTRAINT "WaitlistEntry_student_school_fkey"
FOREIGN KEY ("studentId", "schoolId")
REFERENCES "User" ("id", "schoolId")
ON DELETE RESTRICT
ON UPDATE CASCADE;

ALTER TABLE "Loan"
ADD CONSTRAINT "Loan_student_school_fkey"
FOREIGN KEY ("studentId", "schoolId")
REFERENCES "User" ("id", "schoolId")
ON DELETE RESTRICT
ON UPDATE CASCADE;

ALTER TABLE "Loan"
ADD CONSTRAINT "Loan_issuer_school_fkey"
FOREIGN KEY ("issuedById", "schoolId")
REFERENCES "User" ("id", "schoolId")
ON DELETE RESTRICT
ON UPDATE CASCADE;


-- =========================================================
-- 3. Prevent multiple active loans for one physical copy
-- =========================================================

CREATE UNIQUE INDEX "Loan_one_active_per_copy"
ON "Loan" ("bookCopyId")
WHERE "status" IN ('ACTIVE', 'OVERDUE');


-- =========================================================
-- 4. Prevent duplicate active waitlist entries
-- =========================================================

CREATE UNIQUE INDEX "WaitlistEntry_one_active_per_student_book_library"
ON "WaitlistEntry" ("schoolId", "studentId", "bookId", "libraryId")
WHERE "status" IN ('WAITING', 'NOTIFIED');


-- =========================================================
-- 5. Validate fine amounts and payments
-- =========================================================

ALTER TABLE "Fine"
ADD CONSTRAINT "Fine_amount_nonnegative_check"
CHECK ("amount" >= 0);

ALTER TABLE "Fine"
ADD CONSTRAINT "Fine_amount_paid_valid_check"
CHECK (
  "amountPaid" >= 0
  AND "amountPaid" <= "amount"
);


-- =========================================================
-- 6. Validate school library policies
-- =========================================================

ALTER TABLE "SchoolLibraryPolicy"
ADD CONSTRAINT "SchoolLibraryPolicy_valid_limits_check"
CHECK (
  "maxActiveLoans" > 0
  AND "loanPeriodDays" > 0
  AND "finePerDay" >= 0
  AND "gracePeriodDays" >= 0
);

ALTER TABLE "SchoolLibraryPolicy"
ADD CONSTRAINT "SchoolLibraryPolicy_lost_fine_check"
CHECK (
  (
    "lostBookPolicy" = 'REPLACEMENT_REQUIRED'
    AND "lostBookFixedFine" IS NULL
  )
  OR
  (
    "lostBookPolicy" IN ('REPLACEMENT_OR_FINE', 'FIXED_FINE')
    AND "lostBookFixedFine" IS NOT NULL
    AND "lostBookFixedFine" > 0
  )
);

ALTER TABLE "SchoolLibraryPolicy"
ADD CONSTRAINT "SchoolLibraryPolicy_damaged_fine_check"
CHECK (
  (
    "damagedBookPolicy" = 'FIXED_FINE'
    AND "damagedBookFixedFine" IS NOT NULL
    AND "damagedBookFixedFine" > 0
  )
  OR
  (
    "damagedBookPolicy" <> 'FIXED_FINE'
    AND "damagedBookFixedFine" IS NULL
  )
);


-- =========================================================
-- 7. Validate waitlist positions
-- =========================================================

ALTER TABLE "WaitlistEntry"
ADD CONSTRAINT "WaitlistEntry_position_positive_check"
CHECK ("position" > 0);
