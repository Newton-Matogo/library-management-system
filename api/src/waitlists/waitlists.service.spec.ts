import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import {
  BookCopyStatus,
  BorrowRequestStatus,
  SchoolStatus,
  UserRole,
  WaitlistStatus,
} from '../../generated/prisma/client';
import { WaitlistsService, WaitlistActor } from './waitlists.service';

describe('WaitlistsService', () => {
  let service: WaitlistsService;
  let prisma: any;

  const schoolId = 'school-uuid';
  const borrowerId = 'borrower-uuid';
  const bookId = 'book-uuid';
  const libraryId = 'library-uuid';
  const entryId = 'entry-uuid';
  const requestId = 'request-uuid';

  const student: WaitlistActor = {
    id: borrowerId,
    role: UserRole.STUDENT,
    schoolId,
  };

  const teacher: WaitlistActor = {
    id: 'teacher-uuid',
    role: UserRole.TEACHER,
    schoolId,
  };

  const librarian: WaitlistActor = {
    id: 'librarian-uuid',
    role: UserRole.LIBRARIAN,
    schoolId,
  };

  const schoolAdmin: WaitlistActor = {
    id: 'admin-uuid',
    role: UserRole.SCHOOL_ADMIN,
    schoolId,
  };

  const superAdmin: WaitlistActor = {
    id: 'super-admin-uuid',
    role: UserRole.PLATFORM_SUPER_ADMIN,
    schoolId: null,
  };

  const waitingEntry = {
    id: entryId,
    schoolId,
    borrowerId,
    bookId,
    libraryId,
    position: 1,
    status: WaitlistStatus.WAITING,
    expiresAt: null,
  };

  const notifiedEntry = {
    ...waitingEntry,
    status: WaitlistStatus.NOTIFIED,
    notifiedAt: new Date(),
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
  };

  beforeEach(() => {
    prisma = {
      school: {
        findUnique: jest.fn(),
      },
      user: {
        findUnique: jest.fn(),
      },
      library: {
        findFirst: jest.fn(),
      },
      book: {
        findFirst: jest.fn(),
      },
      bookCopy: {
        findFirst: jest.fn(),
      },
      borrowRequest: {
        findFirst: jest.fn(),
        create: jest.fn(),
      },
      waitlistEntry: {
        findFirst: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
        aggregate: jest.fn(),
        updateMany: jest.fn(),
        findFirstOrThrow: jest.fn(),
      },
      $transaction: jest.fn(),
    };

    service = new WaitlistsService(prisma);

    prisma.school.findUnique.mockResolvedValue({
      id: schoolId,
      status: SchoolStatus.ACTIVE,
    });

    prisma.user.findUnique.mockResolvedValue({
      id: borrowerId,
      schoolId,
      isActive: true,
      role: UserRole.STUDENT,
    });

    prisma.library.findFirst.mockResolvedValue({
      id: libraryId,
      schoolId,
    });

    prisma.book.findFirst.mockResolvedValue({
      id: bookId,
    });
  });

  describe('create', () => {
    const dto = { bookId, libraryId };

    it('should allow a student to join a waitlist', async () => {
      const createdEntry = { ...waitingEntry };

      prisma.$transaction.mockImplementation(async (callback: any) =>
        callback({
          bookCopy: {
            findFirst: jest.fn().mockResolvedValue(null),
          },
          borrowRequest: {
            findFirst: jest.fn().mockResolvedValue(null),
          },
          waitlistEntry: {
            findFirst: jest.fn().mockResolvedValue(null),
            aggregate: jest.fn().mockResolvedValue({
              _max: { position: 0 },
            }),
            create: jest.fn().mockResolvedValue(createdEntry),
          },
        }),
      );

      await expect(service.create(dto, student)).resolves.toEqual(createdEntry);
    });

    it('should allow a teacher to join a waitlist', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: teacher.id,
        schoolId,
        isActive: true,
        role: UserRole.TEACHER,
      });

      prisma.$transaction.mockImplementation(async (callback: any) =>
        callback({
          bookCopy: {
            findFirst: jest.fn().mockResolvedValue(null),
          },
          borrowRequest: {
            findFirst: jest.fn().mockResolvedValue(null),
          },
          waitlistEntry: {
            findFirst: jest.fn().mockResolvedValue(null),
            aggregate: jest.fn().mockResolvedValue({
              _max: { position: 2 },
            }),
            create: jest
              .fn()
              .mockImplementation(({ data }: any) => Promise.resolve(data)),
          },
        }),
      );

      const result = await service.create(dto, teacher);

      expect(result.position).toBe(3);
      expect(result.borrowerId).toBe(teacher.id);
    });

    it('should reject users who are not students or teachers', async () => {
      await expect(service.create(dto, schoolAdmin)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('should reject borrowers without a school', async () => {
      const actor = { ...student, schoolId: null };

      await expect(service.create(dto, actor)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('should reject inactive schools', async () => {
      prisma.school.findUnique.mockResolvedValue({
        id: schoolId,
        status: SchoolStatus.SUSPENDED,
      });

      await expect(service.create(dto, student)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('should reject inactive borrower accounts', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: borrowerId,
        schoolId,
        isActive: false,
        role: UserRole.STUDENT,
      });

      await expect(service.create(dto, student)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('should reject a borrower whose stored role differs from the actor role', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: borrowerId,
        schoolId,
        isActive: true,
        role: UserRole.TEACHER,
      });

      await expect(service.create(dto, student)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('should reject libraries belonging to another school', async () => {
      prisma.library.findFirst.mockResolvedValue(null);

      await expect(service.create(dto, student)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('should reject books belonging to another school', async () => {
      prisma.book.findFirst.mockResolvedValue(null);

      await expect(service.create(dto, student)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('should reject joining when an available copy exists', async () => {
      prisma.$transaction.mockImplementation(async (callback: any) =>
        callback({
          bookCopy: {
            findFirst: jest.fn().mockResolvedValue({
              id: 'copy-uuid',
              status: BookCopyStatus.AVAILABLE,
            }),
          },
        }),
      );

      await expect(service.create(dto, student)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('should reject an existing active borrow request', async () => {
      prisma.$transaction.mockImplementation(async (callback: any) =>
        callback({
          bookCopy: {
            findFirst: jest.fn().mockResolvedValue(null),
          },
          borrowRequest: {
            findFirst: jest.fn().mockResolvedValue({
              id: requestId,
              status: BorrowRequestStatus.PENDING,
            }),
          },
        }),
      );

      await expect(service.create(dto, student)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('should reject duplicate active waitlist entries', async () => {
      prisma.$transaction.mockImplementation(async (callback: any) =>
        callback({
          bookCopy: {
            findFirst: jest.fn().mockResolvedValue(null),
          },
          borrowRequest: {
            findFirst: jest.fn().mockResolvedValue(null),
          },
          waitlistEntry: {
            findFirst: jest.fn().mockResolvedValue(waitingEntry),
          },
        }),
      );

      await expect(service.create(dto, student)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('should allocate the next position after historical entries', async () => {
      const createMock = jest
        .fn()
        .mockImplementation(({ data }: any) => Promise.resolve(data));

      prisma.$transaction.mockImplementation(async (callback: any) =>
        callback({
          bookCopy: {
            findFirst: jest.fn().mockResolvedValue(null),
          },
          borrowRequest: {
            findFirst: jest.fn().mockResolvedValue(null),
          },
          waitlistEntry: {
            findFirst: jest.fn().mockResolvedValue(null),
            aggregate: jest.fn().mockResolvedValue({
              _max: { position: 5 },
            }),
            create: createMock,
          },
        }),
      );

      const result = await service.create(dto, student);

      expect(result.position).toBe(6);
      expect(createMock).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            position: 6,
            status: WaitlistStatus.WAITING,
          }),
        }),
      );
    });
  });

  describe('findMine', () => {
    it('should return only the current borrower entries', async () => {
      prisma.waitlistEntry.findMany.mockResolvedValue([waitingEntry]);

      await expect(service.findMine(student)).resolves.toEqual([waitingEntry]);

      expect(prisma.waitlistEntry.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            schoolId,
            borrowerId,
          },
        }),
      );
    });

    it('should reject staff accounts', async () => {
      await expect(service.findMine(librarian)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });
  });

  describe('findAll', () => {
    it('should allow a school admin to view school waitlists', async () => {
      prisma.waitlistEntry.findMany.mockResolvedValue([waitingEntry]);

      await service.findAll(schoolAdmin);

      expect(prisma.waitlistEntry.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { schoolId },
        }),
      );
    });

    it('should prevent a school admin from viewing another school', async () => {
      await expect(
        service.findAll(schoolAdmin, 'another-school-uuid'),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('should allow a super admin to filter by school', async () => {
      prisma.waitlistEntry.findMany.mockResolvedValue([]);

      await service.findAll(superAdmin, schoolId);

      expect(prisma.waitlistEntry.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { schoolId },
        }),
      );
    });

    it('should restrict librarians to assigned libraries', async () => {
      prisma.waitlistEntry.findMany.mockResolvedValue([]);

      await service.findAll(librarian);

      expect(prisma.waitlistEntry.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            schoolId,
            library: {
              assignments: {
                some: {
                  userId: librarian.id,
                  schoolId,
                },
              },
            },
          }),
        }),
      );
    });

    it('should reject unauthorized users', async () => {
      await expect(service.findAll(student)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });
  });

  describe('cancel', () => {
    it('should allow a borrower to cancel a waiting entry', async () => {
      prisma.waitlistEntry.findFirst.mockResolvedValue(waitingEntry);

      prisma.$transaction.mockImplementation(async (callback: any) =>
        callback({
          waitlistEntry: {
            updateMany: jest.fn().mockResolvedValue({ count: 1 }),
            findFirstOrThrow: jest.fn().mockResolvedValue({
              ...waitingEntry,
              status: WaitlistStatus.CANCELLED,
            }),
          },
        }),
      );

      const result = await service.cancel(entryId, student);

      expect(result.status).toBe(WaitlistStatus.CANCELLED);
    });

    it('should reject cancellation of a fulfilled entry', async () => {
      prisma.waitlistEntry.findFirst.mockResolvedValue({
        ...waitingEntry,
        status: WaitlistStatus.FULFILLED,
      });

      await expect(service.cancel(entryId, student)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('should reject cancellation of another borrower entry', async () => {
      prisma.waitlistEntry.findFirst.mockResolvedValue(null);

      await expect(service.cancel(entryId, student)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('notify', () => {
    const dto = {
      expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    };

    it('should notify the earliest waiting borrower', async () => {
      prisma.waitlistEntry.findFirst.mockResolvedValue(waitingEntry);

      prisma.$transaction.mockImplementation(async (callback: any) =>
        callback({
          waitlistEntry: {
            updateMany: jest.fn().mockResolvedValue({ count: 1 }),
            findFirst: jest
              .fn()
              .mockResolvedValueOnce(null)
              .mockResolvedValueOnce({ id: entryId }),
            findFirstOrThrow: jest.fn().mockResolvedValue({
              ...waitingEntry,
              status: WaitlistStatus.NOTIFIED,
            }),
          },
        }),
      );

      const result = await service.notify(entryId, dto, schoolAdmin);

      expect(result.status).toBe(WaitlistStatus.NOTIFIED);
    });

    it('should reject an expiry date in the past', async () => {
      prisma.waitlistEntry.findFirst.mockResolvedValue(waitingEntry);

      await expect(
        service.notify(
          entryId,
          { expiresAt: new Date(Date.now() - 60_000).toISOString() },
          schoolAdmin,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('should reject an entry that is not waiting', async () => {
      prisma.waitlistEntry.findFirst.mockResolvedValue(notifiedEntry);

      await expect(
        service.notify(entryId, dto, schoolAdmin),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('should reject notification when another offer is active', async () => {
      prisma.waitlistEntry.findFirst.mockResolvedValue(waitingEntry);

      prisma.$transaction.mockImplementation(async (callback: any) =>
        callback({
          waitlistEntry: {
            updateMany: jest.fn().mockResolvedValue({ count: 0 }),
            findFirst: jest.fn().mockResolvedValue({
              id: 'another-entry-uuid',
            }),
          },
        }),
      );

      await expect(
        service.notify(entryId, dto, schoolAdmin),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('should reject notification when the entry is not first in the queue', async () => {
      prisma.waitlistEntry.findFirst.mockResolvedValue(waitingEntry);

      prisma.$transaction.mockImplementation(async (callback: any) =>
        callback({
          waitlistEntry: {
            updateMany: jest.fn().mockResolvedValue({ count: 0 }),
            findFirst: jest
              .fn()
              .mockResolvedValueOnce(null)
              .mockResolvedValueOnce({ id: 'earlier-entry-uuid' }),
          },
        }),
      );

      await expect(
        service.notify(entryId, dto, schoolAdmin),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('should reject unauthorized notification attempts', async () => {
      await expect(
        service.notify(entryId, dto, student),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('accept', () => {
    it('should create a pending borrow request and fulfil the waitlist entry', async () => {
      prisma.waitlistEntry.findFirst.mockResolvedValue(notifiedEntry);

      prisma.$transaction.mockImplementation(async (callback: any) =>
        callback({
          waitlistEntry: {
            findFirst: jest.fn().mockResolvedValue(notifiedEntry),
            updateMany: jest.fn().mockResolvedValue({ count: 1 }),
          },
          borrowRequest: {
            findFirst: jest.fn().mockResolvedValue(null),
            create: jest.fn().mockResolvedValue({
              id: requestId,
              status: BorrowRequestStatus.PENDING,
            }),
          },
          user: {
            findUnique: jest.fn().mockResolvedValue({
              id: borrowerId,
              schoolId,
              isActive: true,
              role: UserRole.STUDENT,
            }),
          },
        }),
      );

      const result = await service.accept(entryId, student);

      expect(result.borrowRequest.status).toBe(BorrowRequestStatus.PENDING);
      expect(result.borrowRequest.id).toBe(requestId);
    });

    it('should reject accepting an entry that is not notified', async () => {
      prisma.waitlistEntry.findFirst.mockResolvedValue(waitingEntry);

      await expect(service.accept(entryId, student)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('should reject an expired offer', async () => {
      prisma.waitlistEntry.findFirst.mockResolvedValue({
        ...notifiedEntry,
        expiresAt: new Date(Date.now() - 60_000),
      });

      await expect(service.accept(entryId, student)).rejects.toBeInstanceOf(
        ConflictException,
      );

      expect(prisma.waitlistEntry.updateMany).toHaveBeenCalled();
    });

    it('should reject acceptance when an active borrow request already exists', async () => {
      prisma.waitlistEntry.findFirst.mockResolvedValue(notifiedEntry);

      prisma.$transaction.mockImplementation(async (callback: any) =>
        callback({
          waitlistEntry: {
            findFirst: jest.fn().mockResolvedValue(notifiedEntry),
          },
          borrowRequest: {
            findFirst: jest.fn().mockResolvedValue({
              id: requestId,
              status: BorrowRequestStatus.PENDING,
            }),
          },
        }),
      );

      await expect(service.accept(entryId, student)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('should reject borrowers whose accounts are no longer active', async () => {
      prisma.waitlistEntry.findFirst.mockResolvedValue(notifiedEntry);

      prisma.user.findUnique.mockResolvedValue({
        id: borrowerId,
        schoolId,
        isActive: false,
        role: UserRole.STUDENT,
      });

      await expect(service.accept(entryId, student)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });
  });

  describe('expire', () => {
    it('should expire a notified entry after its deadline', async () => {
      prisma.waitlistEntry.findFirst.mockResolvedValue({
        ...notifiedEntry,
        expiresAt: new Date(Date.now() - 60_000),
      });

      prisma.waitlistEntry.updateMany.mockResolvedValue({
        count: 1,
      });

      prisma.waitlistEntry.findFirstOrThrow.mockResolvedValue({
        ...notifiedEntry,
        status: WaitlistStatus.EXPIRED,
      });

      const result = await service.expire(entryId, schoolAdmin);

      expect(result.status).toBe(WaitlistStatus.EXPIRED);
    });

    it('should reject expiring an offer before its deadline', async () => {
      prisma.waitlistEntry.findFirst.mockResolvedValue(notifiedEntry);

      await expect(service.expire(entryId, schoolAdmin)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('should reject expiring an entry that is not notified', async () => {
      prisma.waitlistEntry.findFirst.mockResolvedValue(waitingEntry);

      await expect(service.expire(entryId, schoolAdmin)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('should reject unauthorized users', async () => {
      await expect(service.expire(entryId, student)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });
  });
});
