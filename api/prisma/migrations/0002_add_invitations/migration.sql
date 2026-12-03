-- =========================================================
-- 1. Create Invitation table
-- =========================================================

CREATE TABLE "Invitation" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "invitedById" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" "UserRole" NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Invitation_pkey" PRIMARY KEY ("id")
);


-- =========================================================
-- 2. Create indexes
-- =========================================================

CREATE UNIQUE INDEX "Invitation_tokenHash_key"
ON "Invitation"("tokenHash");

CREATE INDEX "Invitation_schoolId_email_idx"
ON "Invitation"("schoolId", "email");

CREATE INDEX "Invitation_expiresAt_idx"
ON "Invitation"("expiresAt");


-- =========================================================
-- 3. Create foreign keys
-- =========================================================

ALTER TABLE "Invitation"
ADD CONSTRAINT "Invitation_schoolId_fkey"
FOREIGN KEY ("schoolId")
REFERENCES "School"("id")
ON DELETE RESTRICT
ON UPDATE CASCADE;

ALTER TABLE "Invitation"
ADD CONSTRAINT "Invitation_invitedById_fkey"
FOREIGN KEY ("invitedById")
REFERENCES "User"("id")
ON DELETE RESTRICT
ON UPDATE CASCADE;

-- Ensure the inviting administrator belongs to the same school.
ALTER TABLE "Invitation"
ADD CONSTRAINT "Invitation_sender_school_fkey"
FOREIGN KEY ("invitedById", "schoolId")
REFERENCES "User"("id", "schoolId")
ON DELETE RESTRICT
ON UPDATE CASCADE;


-- =========================================================
-- 4. Restrict invitation roles
-- =========================================================

ALTER TABLE "Invitation"
ADD CONSTRAINT "Invitation_role_check"
CHECK (
    "role" IN ('LIBRARIAN', 'TEACHER', 'STUDENT')
);