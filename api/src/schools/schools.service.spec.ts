import {
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { SchoolsService } from './schools.service';
import { PrismaService } from '../prisma/prisma.service';
import { SchoolStatus } from '../../generated/prisma/client';

describe('SchoolsService', () => {
  let service: SchoolsService;

  const prisma = {
    school: {
      findUnique: jest.fn(),
      create: jest.fn(),
      findMany: jest.fn(),
      update: jest.fn(),
    },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    service = new SchoolsService(prisma as unknown as PrismaService);
  });

  describe('create', () => {
    it('creates a school with a normalized slug', async () => {
      prisma.school.findUnique.mockResolvedValue(null);

      const createdSchool = {
        id: 'school-1',
        name: 'Green Valley School',
        slug: 'green-valley-school',
        status: SchoolStatus.ACTIVE,
      };

      prisma.school.create.mockResolvedValue(createdSchool);

      const result = await service.create({
        name: '  Green Valley School  ',
      });

      expect(prisma.school.findUnique).toHaveBeenCalledWith({
        where: { slug: 'green-valley-school' },
        select: { id: true },
      });
      expect(prisma.school.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            name: 'Green Valley School',
            slug: 'green-valley-school',
          },
        }),
      );
      expect(result).toEqual(createdSchool);
    });

    it('creates a unique slug when the base slug already exists', async () => {
      prisma.school.findUnique.mockResolvedValue({ id: 'existing-school' });
      prisma.school.create.mockImplementation(({ data }) =>
        Promise.resolve({ ...data }),
      );

      const result = await service.create({ name: 'Green Valley School' });

      expect(result.slug).toMatch(/^green-valley-school-[a-f0-9-]{8}$/);
    });

    it('converts a Prisma unique constraint error into a conflict', async () => {
      prisma.school.findUnique.mockResolvedValue(null);
      prisma.school.create.mockRejectedValue({ code: 'P2002' });

      await expect(
        service.create({ name: 'Green Valley School' }),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('findAll', () => {
    it('returns schools with their counts', async () => {
      const schools = [{ id: 'school-1', name: 'Green Valley School' }];
      prisma.school.findMany.mockResolvedValue(schools);

      await expect(service.findAll()).resolves.toEqual(schools);

      expect(prisma.school.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: { createdAt: 'desc' },
          select: expect.objectContaining({
            _count: {
              select: {
                libraries: true,
                users: true,
                books: true,
              },
            },
          }),
        }),
      );
    });
  });

  describe('findOne', () => {
    it('returns a school by its ID', async () => {
      const school = { id: 'school-1', name: 'Green Valley School' };
      prisma.school.findUnique.mockResolvedValue(school);

      await expect(service.findOne('school-1')).resolves.toEqual(school);
    });

    it('throws when the school does not exist', async () => {
      prisma.school.findUnique.mockResolvedValue(null);

      await expect(service.findOne('missing-id')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('update', () => {
    it('updates the school name and slug', async () => {
      prisma.school.findUnique
        .mockResolvedValueOnce({ id: 'school-1' })
        .mockResolvedValueOnce(null);

      const updatedSchool = {
        id: 'school-1',
        name: 'New Valley School',
        slug: 'new-valley-school',
      };
      prisma.school.update.mockResolvedValue(updatedSchool);

      await expect(
        service.update('school-1', { name: 'New Valley School' }),
      ).resolves.toEqual(updatedSchool);

      expect(prisma.school.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'school-1' },
          data: {
            name: 'New Valley School',
            slug: 'new-valley-school',
          },
        }),
      );
    });

    it('rejects a name already used by another school', async () => {
      prisma.school.findUnique
        .mockResolvedValueOnce({ id: 'school-1' })
        .mockResolvedValueOnce({ id: 'school-2' });

      await expect(
        service.update('school-1', { name: 'Existing School' }),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(prisma.school.update).not.toHaveBeenCalled();
    });

    it('rejects an update with no school information', async () => {
      prisma.school.findUnique.mockResolvedValue({ id: 'school-1' });

      await expect(
        service.update('school-1', {}),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('throws when updating a school that does not exist', async () => {
      prisma.school.findUnique.mockResolvedValue(null);

      await expect(
        service.update('missing-id', { name: 'New Name' }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('updateStatus', () => {
    it('updates the school status', async () => {
      prisma.school.findUnique.mockResolvedValue({ id: 'school-1' });

      const updatedSchool = {
        id: 'school-1',
        name: 'Green Valley School',
        status: SchoolStatus.SUSPENDED,
      };
      prisma.school.update.mockResolvedValue(updatedSchool);

      await expect(
        service.updateStatus('school-1', {
          status: SchoolStatus.SUSPENDED,
        }),
      ).resolves.toEqual(updatedSchool);

      expect(prisma.school.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'school-1' },
          data: { status: SchoolStatus.SUSPENDED },
        }),
      );
    });

    it('throws when changing the status of a school that does not exist', async () => {
      prisma.school.findUnique.mockResolvedValue(null);

      await expect(
        service.updateStatus('missing-id', {
          status: SchoolStatus.SUSPENDED,
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
