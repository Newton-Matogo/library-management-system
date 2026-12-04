ALTER TABLE "Invitation"
DROP CONSTRAINT "Invitation_role_check";

ALTER TABLE "Invitation"
ADD CONSTRAINT "Invitation_role_check"
CHECK (
    "role" IN (
        'SCHOOL_ADMIN',
        'LIBRARIAN',
        'TEACHER',
        'STUDENT'
    )
);
