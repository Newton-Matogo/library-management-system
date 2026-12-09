import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { SchoolLibraryPoliciesService } from './school-library-policies.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  Prisma,
  SchoolStatus,
  UserRole,
  LostBookPolicy,
  DamagedBookPolicy,
} from '../../generated/prisma/client';

describe('SchoolLibraryPoliciesService', () => {
  let service: SchoolLibraryPoliciesService;

  const prisma = {
    school: {
      findUnique: jest.fn(),
    },
    schoolLibraryPolicy: {
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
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

  const platformAdmin = {
    id: 'platform-1',
    role: UserRole.PLATFORM_SUPER_ADMIN,
    schoolId: null,
  };

  const policyDto = {
    maxActiveLoans: 5,
    loanPeriodDays: 21,
    finePerDay: 10,
    gracePeriodDays: 2,
    blockBorrowingWhenOverdue: true,
    lostBookPolicy: LostBookPolicy.REPLACEMENT_REQUIRED,
    damagedBookPolicy: DamagedBookPolicy.LIBRARIAN_ASSESSES,
  };

  beforeEach(() => {
    jest.clearAllMocks();

    service = new SchoolLibraryPoliciesService(
      prisma as unknown as PrismaService,
    );

    prisma.school.findUnique.mockResolvedValue({
      id: 'school-1',
      status: SchoolStatus.ACTIVE,
    });
  });

  describe('create', () => {
    it('should allow a school admin to create their school policy', async () => {
      prisma.schoolLibraryPolicy.create.mockResolvedValue({
        schoolId: 'school-1',
        ...policyDto,
      });

      const result = await service.create(schoolAdmin, policyDto);

      expect(result.schoolId).toBe('school-1');
      expect(prisma.schoolLibraryPolicy.create).toHaveBeenCalledWith({
        data: {
          schoolId: 'school-1',
          ...policyDto,
        },
      });
    });

    it('should reject duplicate school policies', async () => {
      prisma.schoolLibraryPolicy.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          code: 'P2002',
          clientVersion: '7.10.1',
        }),
      );

      await expect(service.create(schoolAdmin, policyDto)).rejects.toThrow(
        ConflictException,
      );
    });

    it('should prevent librarians from creating policies', async () => {
      await expect(service.create(librarian, policyDto)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should prevent a school admin from creating another school policy', async () => {
      await expect(
        service.create(schoolAdmin, policyDto, 'school-2'),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('findOne', () => {
    it('should allow a librarian to view their school policy', async () => {
      prisma.schoolLibraryPolicy.findUnique.mockResolvedValue({
        schoolId: 'school-1',
        ...policyDto,
      });

      const result = await service.findOne(librarian);

      expect(result.schoolId).toBe('school-1');
    });

    it('should return not found when no policy exists', async () => {
      prisma.schoolLibraryPolicy.findUnique.mockResolvedValue(null);

      await expect(service.findOne(schoolAdmin)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should require a school ID for platform administrators', async () => {
      await expect(service.findOne(platformAdmin)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should allow platform administrators to view a specified school policy', async () => {
      prisma.schoolLibraryPolicy.findUnique.mockResolvedValue({
        schoolId: 'school-2',
        ...policyDto,
      });

      const result = await service.findOne(platformAdmin, 'school-2');

      expect(result.schoolId).toBe('school-2');
    });
  });

  describe('update', () => {
    it('should allow a school admin to update their policy', async () => {
      prisma.schoolLibraryPolicy.findUnique.mockResolvedValue({
        id: 'policy-1',
      });

      prisma.schoolLibraryPolicy.update.mockResolvedValue({
        schoolId: 'school-1',
        loanPeriodDays: 30,
      });

      const result = await service.update(schoolAdmin, {
        loanPeriodDays: 30,
      });

      expect(result.loanPeriodDays).toBe(30);
      expect(prisma.schoolLibraryPolicy.update).toHaveBeenCalledWith({
        where: { schoolId: 'school-1' },
        data: { loanPeriodDays: 30 },
      });
    });

    it('should prevent librarians from updating policies', async () => {
      await expect(
        service.update(librarian, { loanPeriodDays: 30 }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should return not found when updating a missing policy', async () => {
      prisma.schoolLibraryPolicy.findUnique.mockResolvedValue(null);

      await expect(
        service.update(schoolAdmin, { loanPeriodDays: 30 }),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
