import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { CreateSchoolDto } from './dto/create-school.dto';
import { UpdateSchoolDto } from './dto/update-school.dto';
import { UpdateSchoolStatusDto } from './dto/update-school-status.dto';

@Injectable()
export class SchoolsService {
  constructor(private readonly prisma: PrismaService) {}

  private createSlug(name: string): string {
    return (
      name
        .toLowerCase()
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'school'
    );
  }

  private isUniqueConstraintError(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'P2002'
    );
  }

  async create(createSchoolDto: CreateSchoolDto) {
    const name = createSchoolDto.name.trim();
    const baseSlug = this.createSlug(name);

    const existingSchool = await this.prisma.school.findUnique({
      where: { slug: baseSlug },
      select: { id: true },
    });

    const slug = existingSchool
      ? `${baseSlug}-${randomUUID().slice(0, 8)}`
      : baseSlug;

    try {
      return await this.prisma.school.create({
        data: { name, slug },
        select: {
          id: true,
          name: true,
          slug: true,
          status: true,
          createdAt: true,
          updatedAt: true,
        },
      });
    } catch (error) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException(
          'A school with a conflicting identifier already exists',
        );
      }
      throw error;
    }
  }

  async findAll() {
    return this.prisma.school.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        slug: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        _count: {
          select: {
            libraries: true,
            users: true,
            books: true,
          },
        },
      },
    });
  }

  async findOne(id: string) {
    const school = await this.prisma.school.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        slug: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        _count: {
          select: {
            libraries: true,
            users: true,
            books: true,
          },
        },
      },
    });

    if (!school) {
      throw new NotFoundException('School not found');
    }

    return school;
  }

  async update(id: string, updateSchoolDto: UpdateSchoolDto) {
    await this.ensureSchoolExists(id);

    const data: { name?: string; slug?: string } = {};

    if (updateSchoolDto.name !== undefined) {
      const name = updateSchoolDto.name.trim();
      const slug = this.createSlug(name);

      const existingSchool = await this.prisma.school.findUnique({
        where: { slug },
        select: { id: true },
      });

      if (existingSchool && existingSchool.id !== id) {
        throw new ConflictException(
          'Another school already uses this school name',
        );
      }

      data.name = name;
      data.slug = slug;
    }

    if (Object.keys(data).length === 0) {
      throw new ConflictException('No school information was provided');
    }

    try {
      return await this.prisma.school.update({
        where: { id },
        data,
        select: {
          id: true,
          name: true,
          slug: true,
          status: true,
          createdAt: true,
          updatedAt: true,
        },
      });
    } catch (error) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException(
          'Another school already uses this school identifier',
        );
      }
      throw error;
    }
  }

  async updateStatus(
    id: string,
    updateSchoolStatusDto: UpdateSchoolStatusDto,
  ) {
    await this.ensureSchoolExists(id);

    return this.prisma.school.update({
      where: { id },
      data: { status: updateSchoolStatusDto.status },
      select: {
        id: true,
        name: true,
        slug: true,
        status: true,
        updatedAt: true,
      },
    });
  }

  private async ensureSchoolExists(id: string) {
    const school = await this.prisma.school.findUnique({
      where: { id },
      select: { id: true },
    });

    if (!school) {
      throw new NotFoundException('School not found');
    }

    return school;
  }
}
