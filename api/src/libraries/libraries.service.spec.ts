import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { LibrariesService } from './libraries.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  SchoolStatus,
  UserRole,
} from '../../generated/prisma/client';

describe('LibrariesService', () => {
  let service: LibrariesService;

  const prisma = {
    library: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    school: {
      findUnique: jest.fn(),
    },
    user: {
      findFirst: jest.fn(),
    },
    libraryAssignment: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      count: jest.fn(),
      delete: jest.fn(),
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

  beforeEach(() => {
    jest.clearAllMocks();
    service = new LibrariesService(prisma as unknown as PrismaService);
  });

  describe('create', () => {
    it('creates a library within the administrator school', async () => {
      prisma.school.findUnique.mockResolvedValue({
        id: 'school-1',
        status: SchoolStatus.ACTIVE,
      });

      const createdLibrary = {
        id: 'library-1',
        schoolId: 'school-1',
        name: 'Main Library',
        code: 'MAIN',
      };

      prisma.library.create.mockResolvedValue(createdLibrary);

      await expect(
        service.create(
          {
            name: ' Main Library ',
            code: ' main ',
          },
          schoolAdmin,
        ),
      ).resolves.toEqual(createdLibrary);

      expect(prisma.library.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            schoolId: 'school-1',
            name: 'Main Library',
            code: 'MAIN',
            address: null,
          },
        }),
      );
    });

    it('prevents a school administrator from creating a library for another school', async () => {
      await expect(
        service.create(
          {
            name: 'Other Library',
            code: 'OTHER',
            schoolId: 'school-2',
          },
          schoolAdmin,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(prisma.library.create).not.toHaveBeenCalled();
    });

    it('rejects library creation for an inactive school', async () => {
      prisma.school.findUnique.mockResolvedValue({
        id: 'school-1',
        status: SchoolStatus.SUSPENDED,
      });

      await expect(
        service.create(
          {
            name: 'Main Library',
            code: 'MAIN',
          },
          schoolAdmin,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prisma.library.create).not.toHaveBeenCalled();
    });

    it('converts duplicate library codes into a conflict', async () => {
      prisma.school.findUnique.mockResolvedValue({
        id: 'school-1',
        status: SchoolStatus.ACTIVE,
      });
      prisma.library.create.mockRejectedValue({ code: 'P2002' });

      await expect(
        service.create(
          {
            name: 'Main Library',
            code: 'MAIN',
          },
          schoolAdmin,
        ),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('prevents students from creating libraries', async () => {
      const student = {
        id: 'student-1',
        role: UserRole.STUDENT,
        schoolId: 'school-1',
      };

      await expect(
        service.create(
          {
            name: 'Main Library',
            code: 'MAIN',
          },
          student,
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('findAll', () => {
    it('limits school administrators to their own school', async () => {
      prisma.library.findMany.mockResolvedValue([]);

      await service.findAll(schoolAdmin);

      expect(prisma.library.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            schoolId: 'school-1',
          },
        }),
      );
    });

    it('prevents school administrators from filtering another school', async () => {
      await expect(
        service.findAll(schoolAdmin, 'school-2'),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(prisma.library.findMany).not.toHaveBeenCalled();
    });
  });

  describe('findMine', () => {
    it('returns only libraries assigned to the librarian', async () => {
      const libraries = [{ id: 'library-1', name: 'Main Library' }];
      prisma.library.findMany.mockResolvedValue(libraries);

      await expect(service.findMine(librarian)).resolves.toEqual(libraries);

      expect(prisma.library.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            schoolId: 'school-1',
            assignments: {
              some: {
                userId: 'librarian-1',
                schoolId: 'school-1',
              },
            },
          },
        }),
      );
    });

    it('rejects users who are not librarians', async () => {
      await expect(
        service.findMine(schoolAdmin),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('findOne', () => {
    it('rejects access when a librarian is not assigned to the library', async () => {
      prisma.library.findFirst.mockResolvedValue(null);

      await expect(
        service.findOne('library-2', librarian),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(prisma.library.findUnique).not.toHaveBeenCalled();
    });
  });

  describe('assignLibrarian', () => {
    it('rejects a user who is not an active librarian in the same school', async () => {
      prisma.library.findFirst.mockResolvedValue({
        id: 'library-1',
        schoolId: 'school-1',
      });
      prisma.user.findFirst.mockResolvedValue(null);

      await expect(
        service.assignLibrarian(
          'library-1',
          'student-1',
          schoolAdmin,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prisma.libraryAssignment.create).not.toHaveBeenCalled();
    });

    it('creates an assignment for an eligible librarian', async () => {
      prisma.library.findFirst.mockResolvedValue({
        id: 'library-1',
        schoolId: 'school-1',
      });
      prisma.user.findFirst.mockResolvedValue({
        id: 'librarian-2',
      });

      const assignment = {
        id: 'assignment-1',
        userId: 'librarian-2',
        libraryId: 'library-1',
      };

      prisma.libraryAssignment.create.mockResolvedValue(assignment);

      await expect(
        service.assignLibrarian(
          'library-1',
          'librarian-2',
          schoolAdmin,
        ),
      ).resolves.toEqual(assignment);

      expect(prisma.libraryAssignment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            userId: 'librarian-2',
            libraryId: 'library-1',
            schoolId: 'school-1',
          },
        }),
      );
    });
  });

  describe('removeLibrarian', () => {
    it('prevents removing a librarian last library assignment', async () => {
      prisma.library.findFirst.mockResolvedValue({
        id: 'library-1',
        schoolId: 'school-1',
      });
      prisma.libraryAssignment.findFirst.mockResolvedValue({
        id: 'assignment-1',
      });
      prisma.libraryAssignment.count.mockResolvedValue(1);

      await expect(
        service.removeLibrarian(
          'library-1',
          'librarian-2',
          schoolAdmin,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prisma.libraryAssignment.delete).not.toHaveBeenCalled();
    });

    it('removes an assignment when the librarian has another assignment', async () => {
      prisma.library.findFirst.mockResolvedValue({
        id: 'library-1',
        schoolId: 'school-1',
      });
      prisma.libraryAssignment.findFirst.mockResolvedValue({
        id: 'assignment-1',
      });
      prisma.libraryAssignment.count.mockResolvedValue(2);
      prisma.libraryAssignment.delete.mockResolvedValue({
        id: 'assignment-1',
      });

      await expect(
        service.removeLibrarian(
          'library-1',
          'librarian-2',
          schoolAdmin,
        ),
      ).resolves.toEqual({
        message: 'Librarian assignment removed successfully',
      });

      expect(prisma.libraryAssignment.delete).toHaveBeenCalledWith({
        where: {
          id: 'assignment-1',
        },
      });
    });
  });
});