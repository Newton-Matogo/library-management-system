import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { GenresService } from './genres.service';
import { PrismaService } from '../prisma/prisma.service';
import { SchoolStatus, UserRole } from '../../generated/prisma/client';

describe('GenresService', () => {
  let service: GenresService;

  const prisma = {
    school: {
      findUnique: jest.fn(),
    },
    genre: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    bookGenre: {
      count: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  const tx = {
    bookGenre: {
      count: jest.fn(),
    },
    genre: {
      delete: jest.fn(),
    },
  };

  const schoolAdmin = {
    id: 'admin-1',
    role: UserRole.SCHOOL_ADMIN,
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

  beforeEach(() => {
    jest.clearAllMocks();

    prisma.$transaction.mockImplementation(
      async (callback: (transaction: typeof tx) => Promise<unknown>) =>
        callback(tx),
    );

    service = new GenresService(prisma as unknown as PrismaService);
  });

  describe('create', () => {
    it('creates a genre for a school administrator using their own school', async () => {
      prisma.school.findUnique.mockResolvedValue({
        id: 'school-1',
        status: SchoolStatus.ACTIVE,
      });
      prisma.genre.findFirst.mockResolvedValue(null);

      const createdGenre = {
        id: 'genre-1',
        schoolId: 'school-1',
        name: '  Science Fiction  '.trim(),
      };

      prisma.genre.create.mockResolvedValue(createdGenre);

      await expect(
        service.create({ name: '  Science Fiction  ' }, schoolAdmin),
      ).resolves.toEqual(createdGenre);

      expect(prisma.genre.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            schoolId: 'school-1',
            name: 'Science Fiction',
          },
        }),
      );
    });

    it('requires schoolId when a platform administrator creates a genre', async () => {
      await expect(
        service.create({ name: 'Science Fiction' }, platformAdmin),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prisma.genre.create).not.toHaveBeenCalled();
    });

    it('allows a platform administrator to create a genre for a specified school', async () => {
      prisma.school.findUnique.mockResolvedValue({
        id: 'school-2',
        status: SchoolStatus.ACTIVE,
      });
      prisma.genre.findFirst.mockResolvedValue(null);
      prisma.genre.create.mockResolvedValue({
        id: 'genre-2',
        schoolId: 'school-2',
        name: 'History',
      });

      await expect(
        service.create(
          { name: 'History', schoolId: 'school-2' },
          platformAdmin,
        ),
      ).resolves.toMatchObject({
        schoolId: 'school-2',
        name: 'History',
      });
    });

    it('rejects duplicate genre names without regard to letter case', async () => {
      prisma.school.findUnique.mockResolvedValue({
        id: 'school-1',
        status: SchoolStatus.ACTIVE,
      });
      prisma.genre.findFirst.mockResolvedValue({ id: 'existing-genre' });

      await expect(
        service.create({ name: 'science fiction' }, schoolAdmin),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(prisma.genre.create).not.toHaveBeenCalled();
    });

    it('rejects creation for an inactive school', async () => {
      prisma.school.findUnique.mockResolvedValue({
        id: 'school-1',
        status: SchoolStatus.SUSPENDED,
      });

      await expect(
        service.create({ name: 'History' }, schoolAdmin),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prisma.genre.create).not.toHaveBeenCalled();
    });

    it('prevents teachers from creating genres', async () => {
      await expect(
        service.create({ name: 'History' }, teacher),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(prisma.genre.create).not.toHaveBeenCalled();
    });

    it('prevents students from creating genres', async () => {
      await expect(
        service.create({ name: 'History' }, student),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(prisma.genre.create).not.toHaveBeenCalled();
    });
  });

  describe('findAll', () => {
    it('returns only genres belonging to the school administrator school', async () => {
      const genres = [{ id: 'genre-1', name: 'History' }];
      prisma.genre.findMany.mockResolvedValue(genres);

      await expect(service.findAll(schoolAdmin)).resolves.toEqual(genres);

      expect(prisma.genre.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { schoolId: 'school-1' },
          orderBy: { name: 'asc' },
        }),
      );
    });

    it('allows teachers to browse their school genres', async () => {
      prisma.genre.findMany.mockResolvedValue([]);

      await expect(service.findAll(teacher)).resolves.toEqual([]);

      expect(prisma.genre.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { schoolId: 'school-1' },
        }),
      );
    });

    it('allows students to browse their school genres', async () => {
      prisma.genre.findMany.mockResolvedValue([]);

      await expect(service.findAll(student)).resolves.toEqual([]);

      expect(prisma.genre.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { schoolId: 'school-1' },
        }),
      );
    });

    it('allows platform administrators to browse genres across schools', async () => {
      prisma.genre.findMany.mockResolvedValue([]);

      await expect(service.findAll(platformAdmin)).resolves.toEqual([]);

      expect(prisma.genre.findMany).toHaveBeenCalledWith(
        expect.not.objectContaining({
          where: expect.anything(),
        }),
      );
    });
  });

  describe('findOne', () => {
    it('returns a genre belonging to the actor school', async () => {
      prisma.genre.findFirst.mockResolvedValue({
        id: 'genre-1',
        schoolId: 'school-1',
        name: 'History',
      });
      prisma.genre.findUnique.mockResolvedValue({
        id: 'genre-1',
        schoolId: 'school-1',
        name: 'History',
      });

      await expect(
        service.findOne('genre-1', teacher),
      ).resolves.toMatchObject({
        id: 'genre-1',
        name: 'History',
      });

      expect(prisma.genre.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: 'genre-1',
            schoolId: 'school-1',
          },
        }),
      );
    });

    it('does not expose a genre belonging to another school', async () => {
      prisma.genre.findFirst.mockResolvedValue(null);

      await expect(
        service.findOne('other-school-genre', student),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(prisma.genre.findUnique).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('updates a genre belonging to the administrator school', async () => {
      prisma.genre.findFirst
        .mockResolvedValueOnce({
          id: 'genre-1',
          schoolId: 'school-1',
          name: 'Old Name',
        })
        .mockResolvedValueOnce(null);

      const updatedGenre = {
        id: 'genre-1',
        schoolId: 'school-1',
        name: 'New Name',
      };
      prisma.genre.update.mockResolvedValue(updatedGenre);

      await expect(
        service.update('genre-1', { name: 'New Name' }, schoolAdmin),
      ).resolves.toEqual(updatedGenre);

      expect(prisma.genre.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'genre-1' },
          data: { name: 'New Name' },
        }),
      );
    });

    it('rejects an update without a genre name', async () => {
      prisma.genre.findFirst.mockResolvedValue({
        id: 'genre-1',
        schoolId: 'school-1',
        name: 'History',
      });

      await expect(
        service.update('genre-1', {}, schoolAdmin),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prisma.genre.update).not.toHaveBeenCalled();
    });

    it('prevents teachers from updating genres', async () => {
      await expect(
        service.update('genre-1', { name: 'New Name' }, teacher),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(prisma.genre.findFirst).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('deletes a genre that is not assigned to any books', async () => {
      prisma.genre.findFirst.mockResolvedValue({
        id: 'genre-1',
        schoolId: 'school-1',
        name: 'History',
      });
      tx.bookGenre.count.mockResolvedValue(0);
      tx.genre.delete.mockResolvedValue({ id: 'genre-1' });

      await expect(
        service.remove('genre-1', schoolAdmin),
      ).resolves.toEqual({
        message: 'Genre deleted successfully',
      });

      expect(prisma.$transaction).toHaveBeenCalled();
      expect(tx.genre.delete).toHaveBeenCalledWith({
        where: { id: 'genre-1' },
      });
    });

    it('prevents deletion when the genre is assigned to books', async () => {
      prisma.genre.findFirst.mockResolvedValue({
        id: 'genre-1',
        schoolId: 'school-1',
        name: 'History',
      });
      tx.bookGenre.count.mockResolvedValue(2);

      await expect(
        service.remove('genre-1', schoolAdmin),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(tx.genre.delete).not.toHaveBeenCalled();
    });

    it('prevents students from deleting genres', async () => {
      await expect(
        service.remove('genre-1', student),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(prisma.genre.findFirst).not.toHaveBeenCalled();
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });
  });
});
