import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { UsersService } from './users.service';
import { PrismaService } from '../prisma/prisma.service';
import { UserRole } from '../../generated/prisma/client';

describe('UsersService', () => {
  let service: UsersService;

  const tx = {
    user: {
      findFirst: jest.fn(),
      count: jest.fn(),
      update: jest.fn(),
    },
  };

  const prisma = {
    user: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  const schoolAdmin = {
    id: 'admin-1',
    role: UserRole.SCHOOL_ADMIN,
    schoolId: 'school-1',
  };

  const platformAdmin = {
    id: 'platform-1',
    role: UserRole.PLATFORM_SUPER_ADMIN,
    schoolId: null,
  };

  beforeEach(() => {
    jest.clearAllMocks();

    prisma.$transaction.mockImplementation(async (callback, options) => {
      expect(options).toEqual({ isolationLevel: 'Serializable' });
      return callback(tx);
    });

    service = new UsersService(prisma as unknown as PrismaService);
  });

  describe('findAll', () => {
    it('limits school administrators to their own school', async () => {
      prisma.user.findMany.mockResolvedValue([]);

      await service.findAll(schoolAdmin);

      expect(prisma.user.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { schoolId: 'school-1' },
        }),
      );
    });

    it('rejects a school administrator without a school assignment', async () => {
      await expect(
        service.findAll({ ...schoolAdmin, schoolId: null }),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(prisma.user.findMany).not.toHaveBeenCalled();
    });

    it('prevents a school administrator from listing another school users', async () => {
      await expect(
        service.findAll(schoolAdmin, 'school-2'),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(prisma.user.findMany).not.toHaveBeenCalled();
    });

    it('allows a platform administrator to filter by school', async () => {
      prisma.user.findMany.mockResolvedValue([]);

      await service.findAll(platformAdmin, 'school-2');

      expect(prisma.user.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { schoolId: 'school-2' },
        }),
      );
    });

    it('rejects students from managing user accounts', async () => {
      await expect(
        service.findAll({
          id: 'student-1',
          role: UserRole.STUDENT,
          schoolId: 'school-1',
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('findOne', () => {
    it('scopes a school administrator lookup to their school', async () => {
      prisma.user.findFirst.mockResolvedValue({
        id: 'user-1',
        schoolId: 'school-1',
      });

      await service.findOne('user-1', schoolAdmin);

      expect(prisma.user.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: 'user-1',
            schoolId: 'school-1',
          },
        }),
      );
    });

    it('rejects a school administrator without a school assignment', async () => {
      await expect(
        service.findOne('user-1', { ...schoolAdmin, schoolId: null }),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(prisma.user.findFirst).not.toHaveBeenCalled();
    });

    it('returns not found for a user outside the administrator school', async () => {
      prisma.user.findFirst.mockResolvedValue(null);

      await expect(
        service.findOne('user-2', schoolAdmin),
      ).rejects.toBeInstanceOf(NotFoundException);

      expect(prisma.user.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: 'user-2',
            schoolId: 'school-1',
          },
        }),
      );
    });
  });

  describe('updateStatus', () => {
    it('prevents an administrator from deactivating their own account', async () => {
      await expect(
        service.updateStatus('admin-1', false, schoolAdmin),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('rejects a school administrator without a school assignment', async () => {
      await expect(
        service.updateStatus('user-1', false, {
          ...schoolAdmin,
          schoolId: null,
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('prevents a school administrator from changing another school administrator', async () => {
      tx.user.findFirst.mockResolvedValue({
        id: 'admin-2',
        role: UserRole.SCHOOL_ADMIN,
        schoolId: 'school-1',
        isActive: true,
      });

      await expect(
        service.updateStatus('admin-2', false, schoolAdmin),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('prevents deactivation of the last active school administrator', async () => {
      tx.user.findFirst.mockResolvedValue({
        id: 'admin-2',
        role: UserRole.SCHOOL_ADMIN,
        schoolId: 'school-1',
        isActive: true,
      });
      tx.user.count.mockResolvedValue(1);

      await expect(
        service.updateStatus('admin-2', false, platformAdmin),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(tx.user.update).not.toHaveBeenCalled();
    });

    it('prevents deactivation of the last active platform administrator', async () => {
      tx.user.findFirst.mockResolvedValue({
        id: 'platform-2',
        role: UserRole.PLATFORM_SUPER_ADMIN,
        schoolId: null,
        isActive: true,
      });
      tx.user.count.mockResolvedValue(1);

      await expect(
        service.updateStatus('platform-2', false, platformAdmin),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(tx.user.update).not.toHaveBeenCalled();
    });

    it('updates status within a serializable transaction when another administrator exists', async () => {
      tx.user.findFirst.mockResolvedValue({
        id: 'admin-2',
        role: UserRole.SCHOOL_ADMIN,
        schoolId: 'school-1',
        isActive: true,
      });
      tx.user.count.mockResolvedValue(2);

      const updated = {
        id: 'admin-2',
        name: 'Administrator',
        email: 'admin@example.com',
        isActive: false,
        updatedAt: new Date(),
      };

      tx.user.update.mockResolvedValue(updated);

      await expect(
        service.updateStatus('admin-2', false, platformAdmin),
      ).resolves.toEqual(updated);

      expect(prisma.$transaction).toHaveBeenCalled();
      expect(tx.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'admin-2' },
          data: { isActive: false },
        }),
      );
    });

    it('converts serialization conflicts into a conflict response', async () => {
      prisma.$transaction.mockRejectedValue({ code: 'P2034' });

      await expect(
        service.updateStatus('admin-2', false, platformAdmin),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });
});
