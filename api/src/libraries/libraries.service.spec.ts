import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { LibrariesService } from './libraries.service';
import { PrismaService } from '../prisma/prisma.service';
import { SchoolStatus, UserRole } from '../../generated/prisma/client';

describe('LibrariesService', () => {
  let service: LibrariesService;

  const transaction = {
    user: {
      findFirst: jest.fn(),
      update: jest.fn(),
    },
    libraryAssignment: {
      findFirst: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      delete: jest.fn(),
    },
  };

  const prisma = {
    $transaction: jest.fn(
      async (callback: (tx: typeof transaction) => Promise<unknown>) =>
        callback(transaction),
    ),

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
    jest.resetAllMocks();

    prisma.$transaction.mockImplementation(
      async (callback: (tx: typeof transaction) => Promise<unknown>) =>
        callback(transaction),
    );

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
      await expect(service.findMine(schoolAdmin)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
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
        service.assignLibrarian('library-1', 'student-1', schoolAdmin),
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
        service.assignLibrarian('library-1', 'librarian-2', schoolAdmin),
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

      transaction.libraryAssignment.findFirst.mockResolvedValue({
        id: 'assignment-1',
      });

      transaction.libraryAssignment.count.mockResolvedValue(1);

      await expect(
        service.removeLibrarian('library-1', 'librarian-2', schoolAdmin),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(transaction.libraryAssignment.delete).not.toHaveBeenCalled();
    });

    it('removes an assignment when the librarian has another assignment', async () => {
      prisma.library.findFirst.mockResolvedValue({
        id: 'library-1',
        schoolId: 'school-1',
      });

      transaction.libraryAssignment.findFirst.mockResolvedValue({
        id: 'assignment-1',
      });

      transaction.libraryAssignment.count.mockResolvedValue(2);

      transaction.libraryAssignment.delete.mockResolvedValue({
        id: 'assignment-1',
      });

      await expect(
        service.removeLibrarian('library-1', 'librarian-2', schoolAdmin),
      ).resolves.toEqual({
        message: 'Librarian assignment removed successfully',
      });

      expect(transaction.libraryAssignment.delete).toHaveBeenCalledWith({
        where: {
          id: 'assignment-1',
        },
      });
    });
  });

  describe('replaceLibrarian', () => {
    const replacementDto = {
      outgoingLibrarianId: 'librarian-1',
      replacementLibrarianId: 'librarian-2',
    };

    const setupReplacement = () => {
      prisma.library.findFirst.mockResolvedValue({
        id: 'library-1',
        schoolId: 'school-1',
      });

      transaction.user.findFirst
        .mockResolvedValueOnce({
          id: 'librarian-1',
          name: 'Outgoing Librarian',
        })
        .mockResolvedValueOnce({
          id: 'librarian-2',
          name: 'Replacement Librarian',
        });

      transaction.libraryAssignment.findFirst
        .mockResolvedValueOnce({ id: 'old-assignment' })
        .mockResolvedValueOnce(null);

      transaction.libraryAssignment.count.mockResolvedValue(2);

      transaction.libraryAssignment.create.mockResolvedValue({
        id: 'new-assignment',
        userId: 'librarian-2',
        libraryId: 'library-1',
        schoolId: 'school-1',
      });

      transaction.libraryAssignment.delete.mockResolvedValue({
        id: 'old-assignment',
      });
    };

    it('replaces a librarian while preserving their account when they have another library', async () => {
      setupReplacement();

      await expect(
        service.replaceLibrarian('library-1', replacementDto, schoolAdmin),
      ).resolves.toMatchObject({
        message: 'Librarian replaced successfully',
        outgoingLibrarian: {
          id: 'librarian-1',
          deactivated: false,
        },
        replacementLibrarian: {
          id: 'librarian-2',
        },
      });

      expect(transaction.libraryAssignment.create).toHaveBeenCalled();
      expect(transaction.libraryAssignment.delete).toHaveBeenCalled();
      expect(transaction.user.update).not.toHaveBeenCalled();
    });

    it('deactivates the outgoing librarian when they have no other library', async () => {
      setupReplacement();
      transaction.libraryAssignment.count.mockResolvedValue(1);

      await expect(
        service.replaceLibrarian(
          'library-1',
          {
            ...replacementDto,
            deactivateOutgoing: true,
          },
          schoolAdmin,
        ),
      ).resolves.toMatchObject({
        outgoingLibrarian: {
          deactivated: true,
        },
      });

      expect(transaction.user.update).toHaveBeenCalledWith({
        where: { id: 'librarian-1' },
        data: { isActive: false },
      });
    });

    it('requires explicit deactivation when the outgoing librarian has no other library', async () => {
      setupReplacement();
      transaction.libraryAssignment.count.mockResolvedValue(1);

      await expect(
        service.replaceLibrarian('library-1', replacementDto, schoolAdmin),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(transaction.libraryAssignment.create).not.toHaveBeenCalled();
    });

    it('rejects replacing a librarian with themselves', async () => {
      await expect(
        service.replaceLibrarian(
          'library-1',
          {
            outgoingLibrarianId: 'librarian-1',
            replacementLibrarianId: 'librarian-1',
          },
          schoolAdmin,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('rejects a replacement librarian who is already assigned', async () => {
      setupReplacement();

      transaction.libraryAssignment.findFirst
        .mockReset()
        .mockResolvedValueOnce({ id: 'old-assignment' })
        .mockResolvedValueOnce({ id: 'existing-assignment' });

      await expect(
        service.replaceLibrarian('library-1', replacementDto, schoolAdmin),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(transaction.libraryAssignment.create).not.toHaveBeenCalled();
    });

    it('rejects deactivation when the outgoing librarian still has other assignments', async () => {
      setupReplacement();

      await expect(
        service.replaceLibrarian(
          'library-1',
          {
            ...replacementDto,
            deactivateOutgoing: true,
          },
          schoolAdmin,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(transaction.user.update).not.toHaveBeenCalled();
    });

    it('rejects an outgoing user who is not an active librarian in the school', async () => {
      prisma.library.findFirst.mockResolvedValue({
        id: 'library-1',
        schoolId: 'school-1',
      });

      transaction.user.findFirst.mockResolvedValueOnce(null);

      await expect(
        service.replaceLibrarian('library-1', replacementDto, schoolAdmin),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(transaction.libraryAssignment.create).not.toHaveBeenCalled();
    });
  });
});
