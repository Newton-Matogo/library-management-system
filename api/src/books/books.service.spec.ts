import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { BooksService } from './books.service';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma, SchoolStatus, UserRole } from '../../generated/prisma/client';

describe('BooksService', () => {
  let service: BooksService;

  const prisma = {
    school: {
      findUnique: jest.fn(),
    },
    book: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    genre: {
      findMany: jest.fn(),
    },
    bookGenre: {
      deleteMany: jest.fn(),
      createMany: jest.fn(),
    },
    bookCopy: {
      count: jest.fn(),
    },
    borrowRequest: {
      count: jest.fn(),
    },
    waitlistEntry: {
      count: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  const tx = {
    book: {
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    genre: {
      findMany: jest.fn(),
    },
    bookGenre: {
      deleteMany: jest.fn(),
      createMany: jest.fn(),
    },
    bookCopy: {
      count: jest.fn(),
    },
    borrowRequest: {
      count: jest.fn(),
    },
    waitlistEntry: {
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

  const existingBook = {
    id: 'book-1',
    schoolId: 'school-1',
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

    service = new BooksService(prisma as unknown as PrismaService);
  });

  describe('create', () => {
    it('creates a book for a school administrator using their own school', async () => {
      prisma.school.findUnique.mockResolvedValue({
        id: 'school-1',
        status: SchoolStatus.ACTIVE,
      });

      prisma.genre.findMany.mockResolvedValue([]);
      prisma.book.findFirst.mockResolvedValue(null);

      const createdBook = {
        id: 'book-1',
        schoolId: 'school-1',
        title: 'Things Fall Apart',
        author: 'Chinua Achebe',
      };

      tx.book.create.mockResolvedValue(createdBook);

      await expect(
        service.create(
          {
            title: '  Things Fall Apart  ',
            author: '  Chinua Achebe  ',
          },
          schoolAdmin,
        ),
      ).resolves.toEqual(createdBook);

      expect(tx.book.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            schoolId: 'school-1',
            title: 'Things Fall Apart',
            author: 'Chinua Achebe',
          }),
        }),
      );
    });

    it('requires schoolId when a platform administrator creates a book', async () => {
      await expect(
        service.create(
          {
            title: 'Things Fall Apart',
            author: 'Chinua Achebe',
          },
          platformAdmin,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(tx.book.create).not.toHaveBeenCalled();
    });

    it('rejects book creation for an inactive school', async () => {
      prisma.school.findUnique.mockResolvedValue({
        id: 'school-1',
        status: SchoolStatus.SUSPENDED,
      });

      await expect(
        service.create(
          {
            title: 'Things Fall Apart',
            author: 'Chinua Achebe',
          },
          schoolAdmin,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(tx.book.create).not.toHaveBeenCalled();
    });

    it('prevents teachers from creating books', async () => {
      await expect(
        service.create(
          {
            title: 'Things Fall Apart',
            author: 'Chinua Achebe',
          },
          teacher,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(tx.book.create).not.toHaveBeenCalled();
    });

    it('creates a book with genres belonging to the same school', async () => {
      prisma.school.findUnique.mockResolvedValue({
        id: 'school-1',
        status: SchoolStatus.ACTIVE,
      });

      prisma.genre.findMany.mockResolvedValue([{ id: 'genre-1' }]);

      prisma.book.findFirst.mockResolvedValue(null);

      tx.book.create.mockResolvedValue({
        id: 'book-1',
        schoolId: 'school-1',
        title: 'Things Fall Apart',
        author: 'Chinua Achebe',
      });

      await expect(
        service.create(
          {
            title: 'Things Fall Apart',
            author: 'Chinua Achebe',
            genreIds: ['genre-1'],
          },
          schoolAdmin,
        ),
      ).resolves.toMatchObject({
        schoolId: 'school-1',
      });

      expect(prisma.genre.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            schoolId: 'school-1',
            id: { in: ['genre-1'] },
          },
        }),
      );
    });

    it('rejects genres that do not belong to the school', async () => {
      prisma.school.findUnique.mockResolvedValue({
        id: 'school-1',
        status: SchoolStatus.ACTIVE,
      });

      prisma.genre.findMany.mockResolvedValue([]);

      await expect(
        service.create(
          {
            title: 'Things Fall Apart',
            author: 'Chinua Achebe',
            genreIds: ['foreign-genre'],
          },
          schoolAdmin,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(tx.book.create).not.toHaveBeenCalled();
    });

    it('rejects duplicate ISBNs within the same school', async () => {
      prisma.school.findUnique.mockResolvedValue({
        id: 'school-1',
        status: SchoolStatus.ACTIVE,
      });

      prisma.genre.findMany.mockResolvedValue([]);

      prisma.book.findFirst.mockResolvedValue({
        id: 'existing-book',
      });

      await expect(
        service.create(
          {
            title: 'Things Fall Apart',
            author: 'Chinua Achebe',
            isbn: '9780385474542',
          },
          schoolAdmin,
        ),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(tx.book.create).not.toHaveBeenCalled();
    });
  });

  describe('findAll', () => {
    it('returns only books belonging to the actor school', async () => {
      prisma.book.findMany.mockResolvedValue([
        { id: 'book-1', schoolId: 'school-1' },
      ]);
      prisma.book.count.mockResolvedValue(1);

      await expect(service.findAll({}, schoolAdmin)).resolves.toMatchObject({
        data: [{ id: 'book-1', schoolId: 'school-1' }],
        meta: {
          total: 1,
          page: 1,
          limit: 10,
          totalPages: 1,
        },
      });

      expect(prisma.book.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { schoolId: 'school-1' },
        }),
      );
    });

    it('allows platform administrators to browse books across schools', async () => {
      prisma.book.findMany.mockResolvedValue([]);
      prisma.book.count.mockResolvedValue(0);

      await service.findAll({}, platformAdmin);

      expect(prisma.book.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {},
        }),
      );
    });

    it('applies search and genre filters', async () => {
      prisma.book.findMany.mockResolvedValue([]);
      prisma.book.count.mockResolvedValue(0);

      await service.findAll(
        {
          search: 'Achebe',
          genreId: 'genre-1',
        },
        student,
      );

      expect(prisma.book.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            schoolId: 'school-1',
            bookGenres: {
              some: { genreId: 'genre-1' },
            },
            OR: expect.any(Array),
          }),
        }),
      );
    });

    it('calculates pagination correctly', async () => {
      prisma.book.findMany.mockResolvedValue([]);
      prisma.book.count.mockResolvedValue(25);

      await expect(
        service.findAll({ page: 2, limit: 10 }, teacher),
      ).resolves.toMatchObject({
        meta: {
          total: 25,
          page: 2,
          limit: 10,
          totalPages: 3,
        },
      });

      expect(prisma.book.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          skip: 10,
          take: 10,
        }),
      );
    });
  });
  describe('findOne', () => {
    it('returns a book accessible to the actor school', async () => {
      prisma.book.findFirst.mockResolvedValue({
        id: 'book-1',
        schoolId: 'school-1',
        title: 'Things Fall Apart',
      });

      prisma.book.findUnique.mockResolvedValue({
        id: 'book-1',
        schoolId: 'school-1',
        title: 'Things Fall Apart',
      });

      await expect(
        service.findOne('book-1', schoolAdmin),
      ).resolves.toMatchObject({
        id: 'book-1',
        title: 'Things Fall Apart',
      });
    });

    it('prevents access to a book belonging to another school', async () => {
      prisma.book.findFirst.mockResolvedValue(null);

      await expect(
        service.findOne('book-foreign', schoolAdmin),
      ).rejects.toThrow(NotFoundException);
    });
  });
  describe('update', () => {
    it('updates a book belonging to the actor school', async () => {
      prisma.book.findFirst.mockResolvedValue({
        id: 'book-1',
        schoolId: 'school-1',
      });

      tx.book.update.mockResolvedValue({
        id: 'book-1',
        schoolId: 'school-1',
        title: 'Updated Book Title',
      });

      await expect(
        service.update(
          'book-1',
          { title: '  Updated Book Title  ' },
          schoolAdmin,
        ),
      ).resolves.toMatchObject({
        id: 'book-1',
        title: 'Updated Book Title',
      });

      expect(tx.book.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { title: 'Updated Book Title' },
        }),
      );
    });

    it('prevents updating a book belonging to another school', async () => {
      prisma.book.findFirst.mockResolvedValue(null);

      await expect(
        service.update('book-foreign', { title: 'Changed Title' }, schoolAdmin),
      ).rejects.toThrow(NotFoundException);

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('prevents teachers from updating books', async () => {
      await expect(
        service.update('book-1', { title: 'Changed Title' }, teacher),
      ).rejects.toThrow(ForbiddenException);

      expect(prisma.book.findFirst).not.toHaveBeenCalled();
    });
    it('replaces book genres during an update', async () => {
      prisma.book.findFirst.mockResolvedValue({
        id: 'book-1',
        schoolId: 'school-1',
      });

      tx.genre.findMany.mockResolvedValue([{ id: 'genre-2' }]);

      tx.book.update.mockResolvedValue({
        id: 'book-1',
        title: 'Updated Book',
      });

      await service.update('book-1', { genreIds: ['genre-2'] }, schoolAdmin);

      expect(tx.bookGenre.deleteMany).toHaveBeenCalledWith({
        where: {
          schoolId: 'school-1',
          bookId: 'book-1',
        },
      });

      expect(tx.bookGenre.createMany).toHaveBeenCalledWith({
        data: [
          {
            schoolId: 'school-1',
            bookId: 'book-1',
            genreId: 'genre-2',
          },
        ],
      });
    });

    it('rejects genres from another school during an update', async () => {
      prisma.book.findFirst.mockResolvedValue({
        id: 'book-1',
        schoolId: 'school-1',
      });

      tx.genre.findMany.mockResolvedValue([]);

      await expect(
        service.update('book-1', { genreIds: ['foreign-genre'] }, schoolAdmin),
      ).rejects.toThrow(BadRequestException);

      expect(tx.bookGenre.deleteMany).not.toHaveBeenCalled();
      expect(tx.book.update).not.toHaveBeenCalled();
    });
  });
  describe('remove', () => {
    it('deletes a book when it has no related records', async () => {
      prisma.book.findFirst.mockResolvedValue({
        id: 'book-1',
        schoolId: 'school-1',
      });

      tx.bookCopy.count.mockResolvedValue(0);
      tx.borrowRequest.count.mockResolvedValue(0);
      tx.waitlistEntry.count.mockResolvedValue(0);
      tx.book.delete.mockResolvedValue({ id: 'book-1' });

      await expect(service.remove('book-1', schoolAdmin)).resolves.toEqual({
        message: 'Book deleted successfully',
      });

      expect(tx.book.delete).toHaveBeenCalledWith({
        where: { id: 'book-1' },
      });
    });

    it('prevents deletion when the book has physical copies', async () => {
      prisma.book.findFirst.mockResolvedValue({
        id: 'book-1',
        schoolId: 'school-1',
      });

      tx.bookCopy.count.mockResolvedValue(2);
      tx.borrowRequest.count.mockResolvedValue(0);
      tx.waitlistEntry.count.mockResolvedValue(0);

      await expect(service.remove('book-1', schoolAdmin)).rejects.toThrow(
        ConflictException,
      );

      expect(tx.book.delete).not.toHaveBeenCalled();
    });

    it('prevents deletion when the book has borrowing requests', async () => {
      prisma.book.findFirst.mockResolvedValue({
        id: 'book-1',
        schoolId: 'school-1',
      });

      tx.bookCopy.count.mockResolvedValue(0);
      tx.borrowRequest.count.mockResolvedValue(1);
      tx.waitlistEntry.count.mockResolvedValue(0);

      await expect(service.remove('book-1', schoolAdmin)).rejects.toThrow(
        ConflictException,
      );

      expect(tx.book.delete).not.toHaveBeenCalled();
    });

    it('prevents deletion when the book has waitlist entries', async () => {
      prisma.book.findFirst.mockResolvedValue({
        id: 'book-1',
        schoolId: 'school-1',
      });

      tx.bookCopy.count.mockResolvedValue(0);
      tx.borrowRequest.count.mockResolvedValue(0);
      tx.waitlistEntry.count.mockResolvedValue(1);

      await expect(service.remove('book-1', schoolAdmin)).rejects.toThrow(
        ConflictException,
      );

      expect(tx.book.delete).not.toHaveBeenCalled();
    });

    it('prevents teachers from deleting books', async () => {
      await expect(service.remove('book-1', teacher)).rejects.toThrow(
        ForbiddenException,
      );

      expect(prisma.book.findFirst).not.toHaveBeenCalled();
    });
  });
});
