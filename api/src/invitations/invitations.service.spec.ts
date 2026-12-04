import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { InvitationsService } from './invitations.service';
import { PrismaService } from '../prisma/prisma.service';
import { SchoolStatus, UserRole } from '../../generated/prisma/client';

describe('InvitationsService', () => {
  let service: InvitationsService;

  const tx = {
    invitation: {
      updateMany: jest.fn(),
    },
    user: {
      create: jest.fn(),
    },
    libraryAssignment: {
      createMany: jest.fn(),
    },
  };

  const prisma = {
    school: {
      findUnique: jest.fn(),
    },
    user: {
      findUnique: jest.fn(),
    },
    invitation: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      updateMany: jest.fn(),
    },
    libraryAssignment: {
      count: jest.fn(),
    },
    library: {
      findMany: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  const platformAdmin = {
    id: 'platform-1',
    role: UserRole.PLATFORM_SUPER_ADMIN,
    schoolId: null,
  };

  const schoolAdmin = {
    id: 'admin-1',
    role: UserRole.SCHOOL_ADMIN,
    schoolId: 'school-1',
  };

  const librarian = {
    id: 'librarian-1',
    role: UserRole.LIBRARIAN,
    schoolId: 'school-1',
  };

  beforeEach(() => {
    jest.clearAllMocks();

    prisma.$transaction.mockImplementation(async (callback) => callback(tx));

    service = new InvitationsService(prisma as unknown as PrismaService);
  });

  describe('create', () => {
    const schoolAdminDto = {
      name: 'New Student',
      email: ' STUDENT@example.com ',
      role: UserRole.STUDENT,
    };

    it('allows a school administrator to invite a student to their school', async () => {
      prisma.school.findUnique.mockResolvedValue({
        id: 'school-1',
        status: SchoolStatus.ACTIVE,
      });
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.invitation.findFirst.mockResolvedValue(null);
      prisma.invitation.create.mockImplementation(({ data }) =>
        Promise.resolve({
          id: 'invitation-1',
          ...data,
          libraryLinks: [],
        }),
      );

      const result = await service.create(schoolAdminDto, schoolAdmin);

      expect(prisma.invitation.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            schoolId: 'school-1',
            invitedById: 'admin-1',
            email: 'student@example.com',
            role: UserRole.STUDENT,
          }),
        }),
      );

      expect(result.invitationToken).toMatch(/^[a-f0-9]{64}$/);
    });

    it('allows a platform administrator to invite a school administrator', async () => {
      prisma.school.findUnique.mockResolvedValue({
        id: 'school-1',
        status: SchoolStatus.ACTIVE,
      });
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.invitation.findFirst.mockResolvedValue(null);
      prisma.invitation.create.mockResolvedValue({
        id: 'invitation-1',
        libraryLinks: [],
      });

      await service.create(
        {
          name: 'School Administrator',
          email: 'admin@example.com',
          role: UserRole.SCHOOL_ADMIN,
          schoolId: 'school-1',
        },
        platformAdmin,
      );

      expect(prisma.invitation.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            schoolId: 'school-1',
            role: UserRole.SCHOOL_ADMIN,
          }),
        }),
      );
    });

    it('prevents a school administrator from inviting users to another school', async () => {
      await expect(
        service.create(
          {
            ...schoolAdminDto,
            schoolId: 'school-2',
          },
          schoolAdmin,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(prisma.invitation.create).not.toHaveBeenCalled();
    });

    it('prevents students from creating invitations', async () => {
      await expect(
        service.create(schoolAdminDto, {
          id: 'student-1',
          role: UserRole.STUDENT,
          schoolId: 'school-1',
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('requires a platform administrator to specify a school', async () => {
      await expect(
        service.create(
          {
            name: 'School Administrator',
            email: 'admin@example.com',
            role: UserRole.SCHOOL_ADMIN,
          },
          platformAdmin,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('rejects invitations to inactive schools', async () => {
      prisma.school.findUnique.mockResolvedValue({
        id: 'school-1',
        status: SchoolStatus.SUSPENDED,
      });

      await expect(
        service.create(schoolAdminDto, schoolAdmin),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prisma.invitation.create).not.toHaveBeenCalled();
    });

    it('rejects an email that already belongs to a user', async () => {
      prisma.school.findUnique.mockResolvedValue({
        id: 'school-1',
        status: SchoolStatus.ACTIVE,
      });
      prisma.user.findUnique.mockResolvedValue({ id: 'existing-user' });

      await expect(
        service.create(schoolAdminDto, schoolAdmin),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(prisma.invitation.create).not.toHaveBeenCalled();
    });

    it('rejects an existing pending invitation', async () => {
      prisma.school.findUnique.mockResolvedValue({
        id: 'school-1',
        status: SchoolStatus.ACTIVE,
      });
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.invitation.findFirst.mockResolvedValue({
        id: 'existing-invitation',
      });

      await expect(
        service.create(schoolAdminDto, schoolAdmin),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('requires librarians to have an existing library assignment before inviting', async () => {
      prisma.libraryAssignment.count.mockResolvedValue(0);

      await expect(
        service.create(
          {
            name: 'New Student',
            email: 'student@example.com',
            role: UserRole.STUDENT,
          },
          librarian,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(prisma.invitation.create).not.toHaveBeenCalled();
    });

    it('requires at least one library for a librarian invitation', async () => {
      prisma.school.findUnique.mockResolvedValue({
        id: 'school-1',
        status: SchoolStatus.ACTIVE,
      });
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.invitation.findFirst.mockResolvedValue(null);

      await expect(
        service.create(
          {
            name: 'New Librarian',
            email: 'librarian@example.com',
            role: UserRole.LIBRARIAN,
          },
          schoolAdmin,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects library IDs belonging to another school', async () => {
      prisma.school.findUnique.mockResolvedValue({
        id: 'school-1',
        status: SchoolStatus.ACTIVE,
      });
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.invitation.findFirst.mockResolvedValue(null);
      prisma.library.findMany.mockResolvedValue([]);

      await expect(
        service.create(
          {
            name: 'New Librarian',
            email: 'librarian@example.com',
            role: UserRole.LIBRARIAN,
            libraryIds: ['library-from-another-school'],
          },
          schoolAdmin,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prisma.library.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: { in: ['library-from-another-school'] },
            schoolId: 'school-1',
          },
        }),
      );
    });
  });

  describe('findAll', () => {
    it('limits school administrators to their school', async () => {
      prisma.invitation.findMany.mockResolvedValue([]);

      await service.findAll(schoolAdmin);

      expect(prisma.invitation.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { schoolId: 'school-1' },
        }),
      );
    });

    it('limits librarians to invitations they created', async () => {
      prisma.invitation.findMany.mockResolvedValue([]);

      await service.findAll(librarian);

      expect(prisma.invitation.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            schoolId: 'school-1',
            invitedById: 'librarian-1',
          },
        }),
      );
    });

    it('rejects students from viewing invitations', async () => {
      await expect(
        service.findAll({
          id: 'student-1',
          role: UserRole.STUDENT,
          schoolId: 'school-1',
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('rejects school administrators without a school assignment', async () => {
      await expect(
        service.findAll({ ...schoolAdmin, schoolId: null }),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(prisma.invitation.findMany).not.toHaveBeenCalled();
    });
  });

  describe('revoke', () => {
    it('revokes a pending invitation using a conditional update', async () => {
      prisma.invitation.updateMany.mockResolvedValue({ count: 1 });
      prisma.invitation.findUnique.mockResolvedValue({
        id: 'invitation-1',
        email: 'student@example.com',
        role: UserRole.STUDENT,
        revokedAt: new Date(),
      });

      await expect(
        service.revoke('invitation-1', schoolAdmin),
      ).resolves.toMatchObject({
        id: 'invitation-1',
        email: 'student@example.com',
      });

      expect(prisma.invitation.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: 'invitation-1',
            schoolId: 'school-1',
            acceptedAt: null,
            revokedAt: null,
            expiresAt: expect.objectContaining({ gt: expect.any(Date) }),
          }),
        }),
      );
    });

    it('rejects revocation when the invitation is already accepted or revoked', async () => {
      prisma.invitation.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.revoke('invitation-1', schoolAdmin),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(prisma.invitation.findUnique).not.toHaveBeenCalled();
    });

    it('rejects librarians from revoking invitations created by others', async () => {
      prisma.invitation.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.revoke('invitation-1', librarian),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(prisma.invitation.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            invitedById: 'librarian-1',
          }),
        }),
      );
    });

    it('rejects students from revoking invitations', async () => {
      await expect(
        service.revoke('invitation-1', {
          id: 'student-1',
          role: UserRole.STUDENT,
          schoolId: 'school-1',
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(prisma.invitation.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('accept', () => {
    const token = 'a'.repeat(64);
    const password = 'StrongPassword123';

    const invitation = {
      id: 'invitation-1',
      schoolId: 'school-1',
      name: 'New Student',
      email: 'student@example.com',
      role: UserRole.STUDENT,
      expiresAt: new Date(Date.now() + 60_000),
      acceptedAt: null,
      revokedAt: null,
      libraryLinks: [],
      school: { status: SchoolStatus.ACTIVE },
    };

    beforeEach(() => {
      prisma.invitation.findUnique.mockResolvedValue(invitation);
      tx.invitation.updateMany.mockResolvedValue({ count: 1 });
      tx.user.create.mockResolvedValue({
        id: 'student-1',
        name: 'New Student',
        email: 'student@example.com',
        role: UserRole.STUDENT,
        schoolId: 'school-1',
        isActive: true,
      });
    });

    it('accepts a valid invitation and creates the user in a transaction', async () => {
      await expect(service.accept(token, password)).resolves.toMatchObject({
        user: {
          id: 'student-1',
          role: UserRole.STUDENT,
          schoolId: 'school-1',
        },
      });

      expect(tx.invitation.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: 'invitation-1',
            acceptedAt: null,
            revokedAt: null,
          }),
        }),
      );

      expect(tx.user.create).toHaveBeenCalled();
      expect(prisma.$transaction).toHaveBeenCalled();
    });

    it('rejects an unknown invitation token', async () => {
      prisma.invitation.findUnique.mockResolvedValue(null);

      await expect(service.accept(token, password)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('rejects an expired invitation', async () => {
      prisma.invitation.findUnique.mockResolvedValue({
        ...invitation,
        expiresAt: new Date(Date.now() - 60_000),
      });

      await expect(service.accept(token, password)).rejects.toBeInstanceOf(
        BadRequestException,
      );

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('rejects a revoked invitation', async () => {
      prisma.invitation.findUnique.mockResolvedValue({
        ...invitation,
        revokedAt: new Date(),
      });

      await expect(service.accept(token, password)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('rejects an already accepted invitation', async () => {
      prisma.invitation.findUnique.mockResolvedValue({
        ...invitation,
        acceptedAt: new Date(),
      });

      await expect(service.accept(token, password)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('rejects invitations for inactive schools', async () => {
      prisma.invitation.findUnique.mockResolvedValue({
        ...invitation,
        school: { status: SchoolStatus.SUSPENDED },
      });

      await expect(service.accept(token, password)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('rejects a token that another request has already claimed', async () => {
      tx.invitation.updateMany.mockResolvedValue({ count: 0 });

      await expect(service.accept(token, password)).rejects.toBeInstanceOf(
        ConflictException,
      );

      expect(tx.user.create).not.toHaveBeenCalled();
    });

    it('rejects passwords exceeding bcrypt 72-byte limit', async () => {
      const longUtf8Password = 'é'.repeat(37);

      await expect(
        service.accept(token, longUtf8Password),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('creates library assignments for an accepted librarian invitation', async () => {
      const librarianInvitation = {
        ...invitation,
        role: UserRole.LIBRARIAN,
        libraryLinks: [{ libraryId: 'library-1', schoolId: 'school-1' }],
      };

      prisma.invitation.findUnique.mockResolvedValue(librarianInvitation);
      tx.user.create.mockResolvedValue({
        id: 'librarian-2',
        name: 'New Student',
        email: 'student@example.com',
        role: UserRole.LIBRARIAN,
        schoolId: 'school-1',
        isActive: true,
      });

      await service.accept(token, password);

      expect(tx.libraryAssignment.createMany).toHaveBeenCalledWith({
        data: [
          {
            userId: 'librarian-2',
            libraryId: 'library-1',
            schoolId: 'school-1',
          },
        ],
      });
    });

    it('rejects a librarian invitation without a library assignment', async () => {
      prisma.invitation.findUnique.mockResolvedValue({
        ...invitation,
        role: UserRole.LIBRARIAN,
        libraryLinks: [],
      });

      await expect(service.accept(token, password)).rejects.toBeInstanceOf(
        BadRequestException,
      );

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('converts duplicate account creation into a conflict', async () => {
      tx.user.create.mockRejectedValue({ code: 'P2002' });

      await expect(service.accept(token, password)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });
  });
});
