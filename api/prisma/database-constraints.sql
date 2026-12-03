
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
