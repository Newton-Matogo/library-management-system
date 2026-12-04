import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { SchoolStatus, UserRole } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateLibraryDto } from './dto/create-library.dto';
import { UpdateLibraryDto } from './dto/update-library.dto';
import { ReplaceLibrarianDto } from './dto/replace-librarian.dto';

export interface LibraryActor {
  id: string;
  role: UserRole;
  schoolId: string | null;
}

@Injectable()
export class LibrariesService {
  constructor(private readonly prisma: PrismaService) {}

  private assertAdministrator(actor: LibraryActor): void {
    if (
      actor.role !== UserRole.PLATFORM_SUPER_ADMIN &&
      actor.role !== UserRole.SCHOOL_ADMIN
    ) {
      throw new ForbiddenException('You cannot administer libraries');
    }
  }

  private getSchoolScope(actor: LibraryActor): string | undefined {
    if (actor.role === UserRole.PLATFORM_SUPER_ADMIN) {
      return undefined;
    }

    if (!actor.schoolId) {
      throw new ForbiddenException('Your account is not assigned to a school');
    }

    return actor.schoolId;
  }

  private async getAccessibleLibrary(libraryId: string, actor: LibraryActor) {
    const where: Record<string, unknown> = { id: libraryId };

    if (actor.role === UserRole.SCHOOL_ADMIN) {
      where.schoolId = this.getSchoolScope(actor);
    } else if (actor.role === UserRole.LIBRARIAN) {
      const schoolId = this.getSchoolScope(actor);

      where.schoolId = schoolId;
      where.assignments = {
        some: {
          userId: actor.id,
          schoolId,
        },
      };
    } else if (actor.role !== UserRole.PLATFORM_SUPER_ADMIN) {
      throw new ForbiddenException('You cannot access this library');
    }

    const library = await this.prisma.library.findFirst({
      where: where as never,
      select: {
        id: true,
        schoolId: true,
      },
    });

    if (!library) {
      throw new NotFoundException('Library not found');
    }

    return library;
  }

  async create(dto: CreateLibraryDto, actor: LibraryActor) {
    this.assertAdministrator(actor);

    let schoolId: string;

    if (actor.role === UserRole.PLATFORM_SUPER_ADMIN) {
      if (!dto.schoolId) {
        throw new BadRequestException(
          'schoolId is required for platform administrators',
        );
      }

      schoolId = dto.schoolId;
    } else {
      const ownSchoolId = this.getSchoolScope(actor);

      if (dto.schoolId && dto.schoolId !== ownSchoolId) {
        throw new ForbiddenException(
          'You cannot create a library for another school',
        );
      }

      schoolId = ownSchoolId!;
    }

    const school = await this.prisma.school.findUnique({
      where: { id: schoolId },
      select: {
        id: true,
        status: true,
      },
    });

    if (!school) {
      throw new NotFoundException('School not found');
    }

    if (school.status !== SchoolStatus.ACTIVE) {
      throw new BadRequestException(
        'Libraries can only be created for active schools',
      );
    }

    try {
      return await this.prisma.library.create({
        data: {
          schoolId,
          name: dto.name.trim(),
          code: dto.code.trim().toUpperCase(),
          address: dto.address?.trim() || null,
        },
        include: {
          _count: {
            select: {
              bookCopies: true,
              assignments: true,
            },
          },
        },
      });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') {
        throw new ConflictException(
          'A library with this code already exists in this school',
        );
      }

      throw error;
    }
  }

  async findAll(actor: LibraryActor, schoolId?: string) {
    this.assertAdministrator(actor);

    const ownSchoolId = this.getSchoolScope(actor);

    if (ownSchoolId && schoolId && schoolId !== ownSchoolId) {
      throw new ForbiddenException('You cannot view another school libraries');
    }

    return this.prisma.library.findMany({
      where: {
        schoolId: ownSchoolId ?? schoolId,
      },
      orderBy: {
        name: 'asc',
      },
      include: {
        _count: {
          select: {
            bookCopies: true,
            assignments: true,
          },
        },
      },
    });
  }

  async findMine(actor: LibraryActor) {
    if (actor.role !== UserRole.LIBRARIAN || !actor.schoolId) {
      throw new ForbiddenException(
        'Only assigned librarians can use this endpoint',
      );
    }

    return this.prisma.library.findMany({
      where: {
        schoolId: actor.schoolId,
        assignments: {
          some: {
            userId: actor.id,
            schoolId: actor.schoolId,
          },
        },
      },
      orderBy: {
        name: 'asc',
      },
      include: {
        _count: {
          select: {
            bookCopies: true,
          },
        },
      },
    });
  }

  async findOne(libraryId: string, actor: LibraryActor) {
    await this.getAccessibleLibrary(libraryId, actor);

    const library = await this.prisma.library.findUnique({
      where: { id: libraryId },
      include: {
        _count: {
          select: {
            bookCopies: true,
            assignments: true,
            borrowRequests: true,
          },
        },
        assignments: {
          select: {
            id: true,
            createdAt: true,
            user: {
              select: {
                id: true,
                name: true,
                email: true,
                role: true,
              },
            },
          },
        },
      },
    });

    if (!library) {
      throw new NotFoundException('Library not found');
    }

    return library;
  }

  async update(libraryId: string, dto: UpdateLibraryDto, actor: LibraryActor) {
    this.assertAdministrator(actor);
    await this.getAccessibleLibrary(libraryId, actor);

    if (
      dto.name === undefined &&
      dto.code === undefined &&
      dto.address === undefined
    ) {
      throw new BadRequestException(
        'Provide at least one library field to update',
      );
    }

    try {
      return await this.prisma.library.update({
        where: { id: libraryId },
        data: {
          ...(dto.name !== undefined && {
            name: dto.name.trim(),
          }),
          ...(dto.code !== undefined && {
            code: dto.code.trim().toUpperCase(),
          }),
          ...(dto.address !== undefined && {
            address: dto.address.trim() || null,
          }),
        },
        include: {
          _count: {
            select: {
              bookCopies: true,
              assignments: true,
            },
          },
        },
      });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') {
        throw new ConflictException(
          'A library with this code already exists in this school',
        );
      }

      throw error;
    }
  }

  async findAssignments(libraryId: string, actor: LibraryActor) {
    this.assertAdministrator(actor);

    const library = await this.getAccessibleLibrary(libraryId, actor);

    return this.prisma.libraryAssignment.findMany({
      where: {
        libraryId: library.id,
        schoolId: library.schoolId,
      },
      orderBy: {
        createdAt: 'asc',
      },
      select: {
        id: true,
        createdAt: true,
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            isActive: true,
          },
        },
      },
    });
  }

  async assignLibrarian(
    libraryId: string,
    userId: string,
    actor: LibraryActor,
  ) {
    this.assertAdministrator(actor);

    const library = await this.getAccessibleLibrary(libraryId, actor);

    const librarian = await this.prisma.user.findFirst({
      where: {
        id: userId,
        schoolId: library.schoolId,
        role: UserRole.LIBRARIAN,
        isActive: true,
      },
      select: {
        id: true,
      },
    });

    if (!librarian) {
      throw new BadRequestException(
        'The selected user must be an active librarian in this school',
      );
    }

    try {
      return await this.prisma.libraryAssignment.create({
        data: {
          userId,
          libraryId: library.id,
          schoolId: library.schoolId,
        },
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
          library: {
            select: {
              id: true,
              name: true,
              code: true,
            },
          },
        },
      });
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') {
        throw new ConflictException(
          'This librarian is already assigned to this library',
        );
      }

      throw error;
    }
  }

  async replaceLibrarian(
    libraryId: string,
    dto: ReplaceLibrarianDto,
    actor: LibraryActor,
  ) {
    this.assertAdministrator(actor);

    if (dto.outgoingLibrarianId === dto.replacementLibrarianId) {
      throw new BadRequestException(
        'The outgoing and replacement librarians must be different',
      );
    }

    const library = await this.getAccessibleLibrary(libraryId, actor);

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const outgoing = await tx.user.findFirst({
            where: {
              id: dto.outgoingLibrarianId,
              schoolId: library.schoolId,
              role: UserRole.LIBRARIAN,
              isActive: true,
            },
            select: {
              id: true,
              name: true,
            },
          });

          if (!outgoing) {
            throw new BadRequestException(
              'The outgoing user must be an active librarian in this school',
            );
          }

          const replacement = await tx.user.findFirst({
            where: {
              id: dto.replacementLibrarianId,
              schoolId: library.schoolId,
              role: UserRole.LIBRARIAN,
              isActive: true,
            },
            select: {
              id: true,
              name: true,
            },
          });

          if (!replacement) {
            throw new BadRequestException(
              'The replacement must be an active librarian in this school',
            );
          }

          const outgoingAssignment = await tx.libraryAssignment.findFirst({
            where: {
              userId: outgoing.id,
              libraryId: library.id,
              schoolId: library.schoolId,
            },
            select: { id: true },
          });

          if (!outgoingAssignment) {
            throw new NotFoundException(
              'The outgoing librarian is not assigned to this library',
            );
          }

          const existingReplacement = await tx.libraryAssignment.findFirst({
            where: {
              userId: replacement.id,
              libraryId: library.id,
              schoolId: library.schoolId,
            },
            select: { id: true },
          });

          if (existingReplacement) {
            throw new ConflictException(
              'The replacement librarian is already assigned to this library',
            );
          }

          const outgoingAssignmentCount = await tx.libraryAssignment.count({
            where: {
              userId: outgoing.id,
              schoolId: library.schoolId,
            },
          });

          const mustDeactivate = outgoingAssignmentCount === 1;

          if (mustDeactivate && dto.deactivateOutgoing !== true) {
            throw new BadRequestException(
              'The outgoing librarian has no other library assignments. Set deactivateOutgoing to true to confirm account deactivation.',
            );
          }

          if (!mustDeactivate && dto.deactivateOutgoing === true) {
            throw new BadRequestException(
              'The outgoing librarian still has other library assignments. Remove or transfer those assignments before deactivation.',
            );
          }

          const newAssignment = await tx.libraryAssignment.create({
            data: {
              userId: replacement.id,
              libraryId: library.id,
              schoolId: library.schoolId,
            },
            select: {
              id: true,
              userId: true,
              libraryId: true,
              schoolId: true,
              createdAt: true,
            },
          });

          await tx.libraryAssignment.delete({
            where: {
              id: outgoingAssignment.id,
            },
          });

          if (mustDeactivate) {
            await tx.user.update({
              where: { id: outgoing.id },
              data: { isActive: false },
            });
          }

          return {
            message: 'Librarian replaced successfully',
            assignment: newAssignment,
            outgoingLibrarian: {
              id: outgoing.id,
              name: outgoing.name,
              deactivated: mustDeactivate,
            },
            replacementLibrarian: {
              id: replacement.id,
              name: replacement.name,
            },
          };
        },
        { isolationLevel: 'Serializable' },
      );
    } catch (error) {
      const code = (error as { code?: string }).code;

      if (code === 'P2002') {
        throw new ConflictException(
          'The replacement librarian is already assigned to this library',
        );
      }

      if (code === 'P2034') {
        throw new ConflictException(
          'The librarian assignments changed concurrently. Please retry the replacement.',
        );
      }

      throw error;
    }
  }

  async removeLibrarian(
    libraryId: string,
    userId: string,
    actor: LibraryActor,
  ) {
    this.assertAdministrator(actor);

    const library = await this.getAccessibleLibrary(libraryId, actor);

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const assignment = await tx.libraryAssignment.findFirst({
            where: {
              libraryId: library.id,
              userId,
              schoolId: library.schoolId,
            },
            select: {
              id: true,
            },
          });

          if (!assignment) {
            throw new NotFoundException('Librarian assignment not found');
          }

          const assignmentCount = await tx.libraryAssignment.count({
            where: {
              userId,
              schoolId: library.schoolId,
            },
          });

          if (assignmentCount <= 1) {
            throw new BadRequestException(
              'A librarian must remain assigned to at least one library',
            );
          }

          await tx.libraryAssignment.delete({
            where: {
              id: assignment.id,
            },
          });

          return {
            message: 'Librarian assignment removed successfully',
          };
        },
        {
          isolationLevel: 'Serializable',
        },
      );
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 'P2034'
      ) {
        throw new ConflictException(
          'The librarian assignments changed during this operation. Please try again.',
        );
      }

      throw error;
    }
  }
}
