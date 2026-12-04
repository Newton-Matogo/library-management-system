import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, SchoolStatus, UserRole } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateGenreDto } from './dto/create-genre.dto';
import { UpdateGenreDto } from './dto/update-genre.dto';

export interface GenreActor {
  id: string;
  role: UserRole;
  schoolId: string | null;
}

@Injectable()
export class GenresService {
  constructor(private readonly prisma: PrismaService) {}

  private getSchoolScope(actor: GenreActor): string | undefined {
    if (actor.role === UserRole.PLATFORM_SUPER_ADMIN) {
      return undefined;
    }

    if (!actor.schoolId) {
      throw new ForbiddenException(
        'Your account is not assigned to a school',
      );
    }

    return actor.schoolId;
  }

  private assertCanManage(actor: GenreActor): void {
    if (
      actor.role !== UserRole.PLATFORM_SUPER_ADMIN &&
      actor.role !== UserRole.SCHOOL_ADMIN &&
      actor.role !== UserRole.LIBRARIAN
    ) {
      throw new ForbiddenException('You cannot manage genres');
    }
  }

  private async getAccessibleGenre(
    genreId: string,
    actor: GenreActor,
  ) {
    const schoolId = this.getSchoolScope(actor);

    const genre = await this.prisma.genre.findFirst({
      where: {
        id: genreId,
        ...(schoolId ? { schoolId } : {}),
      },
      select: {
        id: true,
        schoolId: true,
        name: true,
      },
    });

    if (!genre) {
      throw new NotFoundException('Genre not found');
    }

    return genre;
  }

  private async ensureSchoolIsActive(schoolId: string): Promise<void> {
    const school = await this.prisma.school.findUnique({
      where: { id: schoolId },
      select: { id: true, status: true },
    });

    if (!school) {
      throw new NotFoundException('School not found');
    }

    if (school.status !== SchoolStatus.ACTIVE) {
      throw new BadRequestException(
        'Genres can only be created for active schools',
      );
    }
  }

  private async ensureUniqueName(
    schoolId: string,
    name: string,
    excludeGenreId?: string,
  ): Promise<void> {
    const existingGenre = await this.prisma.genre.findFirst({
      where: {
        schoolId,
        name: {
          equals: name,
          mode: 'insensitive',
        },
        ...(excludeGenreId ? { id: { not: excludeGenreId } } : {}),
      },
      select: { id: true },
    });

    if (existingGenre) {
      throw new ConflictException(
        'A genre with this name already exists in this school',
      );
    }
  }

  async create(dto: CreateGenreDto, actor: GenreActor) {
    this.assertCanManage(actor);

    const ownSchoolId = this.getSchoolScope(actor);

    let schoolId: string;

    if (actor.role === UserRole.PLATFORM_SUPER_ADMIN) {
      if (!dto.schoolId) {
        throw new BadRequestException(
          'schoolId is required for platform administrators',
        );
      }

      schoolId = dto.schoolId;
    } else {
      schoolId = ownSchoolId!;
    }

    const name = dto.name.trim();

    if (!name) {
      throw new BadRequestException('Genre name cannot be blank');
    }

    await this.ensureSchoolIsActive(schoolId);
    await this.ensureUniqueName(schoolId, name);

    try {
      return await this.prisma.genre.create({
        data: {
          schoolId,
          name,
        },
        select: {
          id: true,
          schoolId: true,
          name: true,
          createdAt: true,
          updatedAt: true,
        },
      });
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'A genre with this name already exists in this school',
        );
      }

      throw error;
    }
  }

  async findAll(actor: GenreActor) {
    const schoolId = this.getSchoolScope(actor);

    return this.prisma.genre.findMany({
      ...(schoolId ? { where: { schoolId } } : {}),
      orderBy: {
        name: 'asc',
      },
      select: {
        id: true,
        schoolId: true,
        name: true,
        createdAt: true,
        updatedAt: true,
        _count: {
          select: {
            bookGenres: true,
          },
        },
      },
    });
  }

  async findOne(genreId: string, actor: GenreActor) {
    const genre = await this.getAccessibleGenre(genreId, actor);

    return this.prisma.genre.findUnique({
      where: {
        id: genre.id,
      },
      select: {
        id: true,
        schoolId: true,
        name: true,
        createdAt: true,
        updatedAt: true,
        _count: {
          select: {
            bookGenres: true,
          },
        },
      },
    });
  }

  async update(
    genreId: string,
    dto: UpdateGenreDto,
    actor: GenreActor,
  ) {
    this.assertCanManage(actor);

    const genre = await this.getAccessibleGenre(genreId, actor);

    if (dto.name === undefined) {
      throw new BadRequestException('Provide a genre name to update');
    }

    const name = dto.name.trim();

    if (!name) {
      throw new BadRequestException('Genre name cannot be blank');
    }

    await this.ensureUniqueName(genre.schoolId, name, genre.id);

    try {
      return await this.prisma.genre.update({
        where: {
          id: genre.id,
        },
        data: {
          name,
        },
        select: {
          id: true,
          schoolId: true,
          name: true,
          createdAt: true,
          updatedAt: true,
        },
      });
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'A genre with this name already exists in this school',
        );
      }

      throw error;
    }
  }

  async remove(genreId: string, actor: GenreActor) {
    this.assertCanManage(actor);

    const genre = await this.getAccessibleGenre(genreId, actor);

    try {
      await this.prisma.$transaction(
        async (tx) => {
          const bookCount = await tx.bookGenre.count({
            where: {
              schoolId: genre.schoolId,
              genreId: genre.id,
            },
          });

          if (bookCount > 0) {
            throw new ConflictException(
              'This genre is assigned to books and cannot be deleted',
            );
          }

          await tx.genre.delete({
            where: {
              id: genre.id,
            },
          });
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        },
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2034'
      ) {
        throw new ConflictException(
          'The genre changed during deletion. Please try again',
        );
      }

      throw error;
    }

    return {
      message: 'Genre deleted successfully',
    };
  }
}
