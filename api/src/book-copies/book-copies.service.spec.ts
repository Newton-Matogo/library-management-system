import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { BookCopiesService } from './book-copies.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  BookCopyStatus,
  LoanStatus,
  SchoolStatus,
  UserRole,
} from '../../generated/prisma/client';

describe('BookCopiesService', () => {
  let service: BookCopiesService;

  const prisma = {
    school: {
      findUnique: jest.fn(),
    },
    library: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
    },
    book: {
      findFirst: jest.fn(),
    },
    bookCopy: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    loan: {
      count: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  const tx = {
    bookCopy: {
      create: jest.fn(),
      delete: jest.fn(),
    },
    loan: {
      count: jest.fn(),
    },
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

  const teacher = {
    id: 'teacher-1',
    role: UserRole.TEACHER,
    schoolId: 'school-1',
  };

  const student = {
    id: 'student-1',
    role: UserRole.STUDENT,
    schoolId: 'school-1',
  };

  const platformAdmin = {
    id: 'platform-1',
    role: UserRole.PLATFORM_SUPER_ADMIN,
    schoolId: null,
  };

  const existingCopy = {
    id: 'copy-1',
    schoolId: 'school-1',
    bookId: 'book-1',
    libraryId: 'library-1',
    barcode: 'BAR-001',
    status: BookCopyStatus.AVAILABLE,
  };

  beforeEach(() => {
    jest.clearAllMocks();

    prisma.$transaction.mockImplementation(async (input: unknown) => {
      if (Array.isArray(input)) {
        return Promise.all(input);
      }

      if (typeof input === 'function') {
        return input(tx);
      }

      throw new Error('Unsupported transaction input');
    });

    service = new BookCopiesService(
      prisma as unknown as PrismaService,
    );
  });

  describe('create', () => {
    const dto = {
      bookId: 'book-1',
      libraryId: 'library-1',
      barcode: ' BAR-001 ',
    };

    it('creates an available copy for a school administrator', async () => {
      prisma.library.findFirst.mockResolvedValue({
        id: 'library-1',
        schoolId: 'school-1',
      });
      prisma.school.findUnique.mockResolvedValue({
        id: 'school-1',
        status: SchoolStatus.ACTIVE,
      });
      prisma.book.findFirst.mockResolvedValue({
        id: 'book-1',
      });

      const createdCopy = {
        ...existingCopy,
        barcode: 'BAR-001',
      };
      tx.bookCopy.create.mockResolvedValue(createdCopy);

      await expect(
        service.create(dto, schoolAdmin),
      ).resolves.toEqual(createdCopy);

      expect(tx.bookCopy.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            schoolId: 'school-1',
            bookId: 'book-1',
            libraryId: 'library-1',
            barcode: 'BAR-001',
            status: BookCopyStatus.AVAILABLE,
          }),
        }),
      );
    });

    it('rejects teachers from creating inventory', async () => {
      await expect(
        service.create(dto, teacher),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(prisma.bookCopy.create).not.toHaveBeenCalled();
    });

    it('rejects students from creating inventory', async () => {
      await expect(
        service.create(dto, student),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('rejects librarians who are not assigned to the selected library', async () => {
      prisma.library.findFirst.mockResolvedValue(null);

      await expect(
        service.create(dto, librarian),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(prisma.school.findUnique).not.toHaveBeenCalled();
    });

    it('rejects creation for an inactive school', async () => {
      prisma.library.findFirst.mockResolvedValue({
        id: 'library-1',
        schoolId: 'school-1',
      });
      prisma.school.findUnique.mockResolvedValue({
        id: 'school-1',
        status: SchoolStatus.SUSPENDED,
      });

      await expect(
        service.create(dto, schoolAdmin),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prisma.book.findFirst).not.toHaveBeenCalled();
    });

    it('rejects a book that does not belong to the library school', async () => {
      prisma.library.findFirst.mockResolvedValue({
        id: 'library-1',
        schoolId: 'school-1',
      });
      prisma.school.findUnique.mockResolvedValue({
        id: 'school-1',
        status: SchoolStatus.ACTIVE,
      });
      prisma.book.findFirst.mockResolvedValue(null);

      await expect(
        service.create(dto, schoolAdmin),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(tx.bookCopy.create).not.toHaveBeenCalled();
    });

    it('requires a school assignment for non-platform users', async () => {
      await expect(
        service.create(dto, {
          ...schoolAdmin,
          schoolId: null,
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('findAll', () => {
    it('returns paginated copies scoped to the administrator school', async () => {
      prisma.bookCopy.findMany.mockResolvedValue([existingCopy]);
      prisma.bookCopy.count.mockResolvedValue(1);

      await expect(
        service.findAll({}, schoolAdmin),
      ).resolves.toEqual({
        data: [existingCopy],
        meta: {
          total: 1,
          page: 1,
          limit: 10,
          totalPages: 1,
        },
      });

      expect(prisma.bookCopy.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            schoolId: 'school-1',
          }),
        }),
      );
    });

    it('restricts librarian inventory to assigned libraries', async () => {
      prisma.library.findMany.mockResolvedValue([
        { id: 'library-1' },
        { id: 'library-2' },
      ]);
      prisma.bookCopy.findMany.mockResolvedValue([]);
      prisma.bookCopy.count.mockResolvedValue(0);

      await service.findAll({}, librarian);

      expect(prisma.library.findMany).toHaveBeenCalledWith({
        where: {
          schoolId: 'school-1',
          assignments: {
            some: {
              userId: 'librarian-1',
              schoolId: 'school-1',
            },
          },
        },
        select: {
          id: true,
        },
      });

      expect(prisma.bookCopy.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            schoolId: 'school-1',
            libraryId: {
              in: ['library-1', 'library-2'],
            },
          }),
        }),
      );
    });

    it('rejects teachers from listing physical inventory', async () => {
      await expect(
        service.findAll({}, teacher),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(prisma.bookCopy.findMany).not.toHaveBeenCalled();
    });

    it('rejects students from listing physical inventory', async () => {
      await expect(
        service.findAll({}, student),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('allows platform administrators to list inventory across schools', async () => {
      prisma.bookCopy.findMany.mockResolvedValue([]);
      prisma.bookCopy.count.mockResolvedValue(0);

      await service.findAll({}, platformAdmin);

      expect(prisma.bookCopy.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {},
        }),
      );
    });
  });

  describe('findOne', () => {
    it('returns a copy accessible to a school administrator', async () => {
      prisma.bookCopy.findFirst.mockResolvedValue(existingCopy);
      prisma.library.findFirst.mockResolvedValue({
        id: 'library-1',
        schoolId: 'school-1',
      });
      prisma.bookCopy.findUnique.mockResolvedValue(existingCopy);

      await expect(
        service.findOne('copy-1', schoolAdmin),
      ).resolves.toEqual(existingCopy);

      expect(prisma.bookCopy.findFirst).toHaveBeenCalledWith({
        where: {
          id: 'copy-1',
          schoolId: 'school-1',
        },
        select: expect.any(Object),
      });
    });

    it('rejects access to a copy from another school', async () => {
      prisma.bookCopy.findFirst.mockResolvedValue(null);

      await expect(
        service.findOne('copy-1', schoolAdmin),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(prisma.bookCopy.findUnique).not.toHaveBeenCalled();
    });

    it('rejects librarians who are not assigned to the copy library', async () => {
      prisma.bookCopy.findFirst.mockResolvedValue(existingCopy);
      prisma.library.findFirst.mockResolvedValue(null);

      await expect(
        service.findOne('copy-1', librarian),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(prisma.bookCopy.findUnique).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('updates a barcode after trimming whitespace', async () => {
      prisma.bookCopy.findFirst.mockResolvedValue(existingCopy);
      prisma.library.findFirst.mockResolvedValue({
        id: 'library-1',
        schoolId: 'school-1',
      });
      prisma.bookCopy.update.mockResolvedValue({
        ...existingCopy,
        barcode: 'BAR-002',
      });

      await expect(
        service.update(
          'copy-1',
          { barcode: ' BAR-002 ' },
          schoolAdmin,
        ),
      ).resolves.toEqual({
        ...existingCopy,
        barcode: 'BAR-002',
      });

      expect(prisma.bookCopy.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            barcode: 'BAR-002',
          },
        }),
      );
    });

    it('rejects blank barcodes', async () => {
      prisma.bookCopy.findFirst.mockResolvedValue(existingCopy);
      prisma.library.findFirst.mockResolvedValue({
        id: 'library-1',
        schoolId: 'school-1',
      });

      await expect(
        service.update(
          'copy-1',
          { barcode: '   ' },
          schoolAdmin,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prisma.bookCopy.update).not.toHaveBeenCalled();
    });

    it('does not allow manual transition to BORROWED', async () => {
      prisma.bookCopy.findFirst.mockResolvedValue(existingCopy);
      prisma.library.findFirst.mockResolvedValue({
        id: 'library-1',
        schoolId: 'school-1',
      });

      await expect(
        service.update(
          'copy-1',
          { status: BookCopyStatus.BORROWED },
          schoolAdmin,
        ),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(prisma.bookCopy.update).not.toHaveBeenCalled();
    });

    it('does not allow a borrowed copy to be manually updated', async () => {
      prisma.bookCopy.findFirst.mockResolvedValue({
        ...existingCopy,
        status: BookCopyStatus.BORROWED,
      });
      prisma.library.findFirst.mockResolvedValue({
        id: 'library-1',
        schoolId: 'school-1',
      });

      await expect(
        service.update(
          'copy-1',
          { status: BookCopyStatus.AVAILABLE },
          schoolAdmin,
        ),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(prisma.bookCopy.update).not.toHaveBeenCalled();
    });

    it('does not allow a lost copy to be manually updated', async () => {
      prisma.bookCopy.findFirst.mockResolvedValue({
        ...existingCopy,
        status: BookCopyStatus.LOST,
      });
      prisma.library.findFirst.mockResolvedValue({
        id: 'library-1',
        schoolId: 'school-1',
      });

      await expect(
        service.update(
          'copy-1',
          { status: BookCopyStatus.AVAILABLE },
          schoolAdmin,
        ),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('allows an available copy to be marked damaged', async () => {
      prisma.bookCopy.findFirst.mockResolvedValue(existingCopy);
      prisma.library.findFirst.mockResolvedValue({
        id: 'library-1',
        schoolId: 'school-1',
      });
      prisma.bookCopy.update.mockResolvedValue({
        ...existingCopy,
        status: BookCopyStatus.DAMAGED,
      });

      await expect(
        service.update(
          'copy-1',
          { status: BookCopyStatus.DAMAGED },
          schoolAdmin,
        ),
      ).resolves.toMatchObject({
        status: BookCopyStatus.DAMAGED,
      });
    });

    it('rejects invalid status transitions', async () => {
      prisma.bookCopy.findFirst.mockResolvedValue({
        ...existingCopy,
        status: BookCopyStatus.DAMAGED,
      });
      prisma.library.findFirst.mockResolvedValue({
        id: 'library-1',
        schoolId: 'school-1',
      });

      await expect(
        service.update(
          'copy-1',
          { status: BookCopyStatus.BORROWED },
          schoolAdmin,
        ),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('rejects marking a copy lost when it has an active loan', async () => {
      prisma.bookCopy.findFirst.mockResolvedValue(existingCopy);
      prisma.library.findFirst.mockResolvedValue({
        id: 'library-1',
        schoolId: 'school-1',
      });
      prisma.loan.count.mockResolvedValue(1);

      await expect(
        service.update(
          'copy-1',
          { status: BookCopyStatus.LOST },
          schoolAdmin,
        ),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(prisma.bookCopy.update).not.toHaveBeenCalled();
    });

    it('rejects an update without any fields', async () => {
      prisma.bookCopy.findFirst.mockResolvedValue(existingCopy);
      prisma.library.findFirst.mockResolvedValue({
        id: 'library-1',
        schoolId: 'school-1',
      });

      await expect(
        service.update(
          'copy-1',
          {},
          schoolAdmin,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('remove', () => {
    it('deletes a copy without loan history', async () => {
      prisma.bookCopy.findFirst.mockResolvedValue(existingCopy);
      prisma.library.findFirst.mockResolvedValue({
        id: 'library-1',
        schoolId: 'school-1',
      });
      tx.loan.count.mockResolvedValue(0);

      await expect(
        service.remove('copy-1', schoolAdmin),
      ).resolves.toEqual({
        message: 'Book copy deleted successfully',
      });

      expect(tx.bookCopy.delete).toHaveBeenCalledWith({
        where: {
          id: 'copy-1',
        },
      });
    });

    it('prevents deleting a copy with loan history', async () => {
      prisma.bookCopy.findFirst.mockResolvedValue(existingCopy);
      prisma.library.findFirst.mockResolvedValue({
        id: 'library-1',
        schoolId: 'school-1',
      });
      tx.loan.count.mockResolvedValue(1);

      await expect(
        service.remove('copy-1', schoolAdmin),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(tx.bookCopy.delete).not.toHaveBeenCalled();
    });

    it('rejects teachers from deleting inventory', async () => {
      await expect(
        service.remove('copy-1', teacher),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(prisma.bookCopy.delete).not.toHaveBeenCalled();
    });
  });
});
