-- Create InvitationLibrary table
CREATE TABLE "InvitationLibrary" (
    "id" UUID NOT NULL,
    "invitationId" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "libraryId" UUID NOT NULL,

    CONSTRAINT "InvitationLibrary_pkey" PRIMARY KEY ("id")
);

-- Create indexes
CREATE INDEX "InvitationLibrary_schoolId_idx"
ON "InvitationLibrary"("schoolId");

CREATE INDEX "InvitationLibrary_libraryId_idx"
ON "InvitationLibrary"("libraryId");

CREATE UNIQUE INDEX "InvitationLibrary_invitationId_libraryId_key"
ON "InvitationLibrary"("invitationId", "libraryId");

-- Add composite unique key to Invitation
CREATE UNIQUE INDEX "Invitation_id_schoolId_key"
ON "Invitation"("id", "schoolId");

-- Enforce same-school invitation relationship
ALTER TABLE "InvitationLibrary"
ADD CONSTRAINT "InvitationLibrary_invitationId_schoolId_fkey"
FOREIGN KEY ("invitationId", "schoolId")
REFERENCES "Invitation"("id", "schoolId")
ON DELETE CASCADE
ON UPDATE CASCADE;

-- Enforce same-school library relationship
ALTER TABLE "InvitationLibrary"
ADD CONSTRAINT "InvitationLibrary_libraryId_schoolId_fkey"
FOREIGN KEY ("libraryId", "schoolId")
REFERENCES "Library"("id", "schoolId")
ON DELETE RESTRICT
ON UPDATE CASCADE;