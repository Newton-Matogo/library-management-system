import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import {
  BorrowRequestStatus,
  SchoolStatus,
  UserRole,
} from '../../generated/prisma/client';
import {
  BorrowRequestsService,
  BorrowRequestActor,
} from './borrow-requests.service';

describe('BorrowRequestsService', () => {
  let service: BorrowRequestsService;
  let prisma: any;

  const schoolId = 'school-uuid';
  const borrowerId = 'borrower-uuid';
  const bookId = 'book-uuid';
  const libraryId = 'library-uuid';
  const requestId = 'request-uuid';

  const student: BorrowRequestActor = {
    id: borrowerId,
    role: UserRole.STUDENT,
    schoolId,
  };

  const librarian: BorrowRequestActor = {
    id: 'librarian-uuid',
    role: UserRole.LIBRARIAN,
    schoolId,
  };

  const schoolAdmin: BorrowRequestActor = {
    id: 'admin-uuid',
    role: UserRole.SCHOOL_ADMIN,
    schoolId,
  };

  const superAdmin: BorrowRequestActor = {
    id: 'super-admin-uuid',
    role: UserRole.PLATFORM_SUPER_ADMIN,
    schoolId: null,
  };

  const pendingRequest = {
    id: requestId,
    schoolId,
    status: BorrowRequestStatus.PENDING,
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
      borrowRequest: {
        findFirst: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
        updateMany: jest.fn(),
        findFirstOrThrow: jest.fn(),
      },
      $transaction: jest.fn(),
    };

    service = new BorrowRequestsService(prisma);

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

    it('should create a borrow request for an eligible student', async () => {
      prisma.borrowRequest.findFirst.mockResolvedValue(null);

      const createdRequest = {
        ...pendingRequest,
        borrowerId,
        bookId,
        libraryId,
      };

      prisma.$transaction.mockImplementation(async (callback: any) =>
        callback({
          borrowRequest: {
            findFirst: jest.fn().mockResolvedValue(null),
            create: jest.fn().mockResolvedValue(createdRequest),
          },
        }),
      );

      await expect(service.create(dto, student)).resolves.toEqual(
        createdRequest,
      );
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

    it('should reject duplicate active requests', async () => {
      prisma.borrowRequest.findFirst.mockResolvedValue(pendingRequest);

      prisma.$transaction.mockImplementation(async (callback: any) =>
        callback({
          borrowRequest: {
            findFirst: jest.fn().mockResolvedValue(pendingRequest),
            create: jest.fn(),
          },
        }),
      );

      await expect(service.create(dto, student)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });
  });

  describe('findMine', () => {
    it('should return only the current borrower requests', async () => {
      prisma.borrowRequest.findMany.mockResolvedValue([pendingRequest]);

      await expect(service.findMine(student)).resolves.toEqual([
        pendingRequest,
      ]);

      expect(prisma.borrowRequest.findMany).toHaveBeenCalledWith(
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
    it('should allow a school admin to view school requests', async () => {
      prisma.borrowRequest.findMany.mockResolvedValue([pendingRequest]);

      await service.findAll(schoolAdmin);

      expect(prisma.borrowRequest.findMany).toHaveBeenCalledWith(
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
      prisma.borrowRequest.findMany.mockResolvedValue([]);

      await service.findAll(superAdmin, schoolId);

      expect(prisma.borrowRequest.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { schoolId },
        }),
      );
    });

    it('should restrict librarians to assigned libraries', async () => {
      prisma.borrowRequest.findMany.mockResolvedValue([]);

      await service.findAll(librarian);

      expect(prisma.borrowRequest.findMany).toHaveBeenCalledWith(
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
  });

  describe('approve', () => {
    it('should approve a pending request', async () => {
      prisma.borrowRequest.findFirst.mockResolvedValue(pendingRequest);
      prisma.borrowRequest.updateMany.mockResolvedValue({
        count: 1,
      });
      prisma.borrowRequest.findFirstOrThrow.mockResolvedValue({
        ...pendingRequest,
        status: BorrowRequestStatus.APPROVED,
      });

      prisma.$transaction.mockImplementation(async (callback: any) =>
        callback({
          borrowRequest: {
            updateMany: prisma.borrowRequest.updateMany,
            findFirstOrThrow: prisma.borrowRequest.findFirstOrThrow,
          },
        }),
      );

      const result = await service.approve(requestId, schoolAdmin);

      expect(result.status).toBe(BorrowRequestStatus.APPROVED);
    });

    it('should reject approval of an already reviewed request', async () => {
      prisma.borrowRequest.findFirst.mockResolvedValue({
        ...pendingRequest,
        status: BorrowRequestStatus.REJECTED,
      });

      await expect(
        service.approve(requestId, schoolAdmin),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('should reject a request outside the librarian assigned libraries', async () => {
      prisma.borrowRequest.findFirst.mockResolvedValue(null);

      await expect(
        service.approve(requestId, librarian),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('reject', () => {
    it('should reject a pending request with a reason', async () => {
      prisma.borrowRequest.findFirst.mockResolvedValue(pendingRequest);
      prisma.borrowRequest.updateMany.mockResolvedValue({
        count: 1,
      });
      prisma.borrowRequest.findFirstOrThrow.mockResolvedValue({
        ...pendingRequest,
        status: BorrowRequestStatus.REJECTED,
        rejectionReason: 'Book unavailable',
      });

      prisma.$transaction.mockImplementation(async (callback: any) =>
        callback({
          borrowRequest: {
            updateMany: prisma.borrowRequest.updateMany,
            findFirstOrThrow: prisma.borrowRequest.findFirstOrThrow,
          },
        }),
      );

      const result = await service.reject(
        requestId,
        { reason: 'Book unavailable' },
        schoolAdmin,
      );

      expect(result.status).toBe(BorrowRequestStatus.REJECTED);
      expect(result.rejectionReason).toBe('Book unavailable');
    });

    it('should reject a request that has already been reviewed', async () => {
      prisma.borrowRequest.findFirst.mockResolvedValue({
        ...pendingRequest,
        status: BorrowRequestStatus.APPROVED,
      });

      await expect(
        service.reject(requestId, { reason: 'Not available' }, schoolAdmin),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });
});
