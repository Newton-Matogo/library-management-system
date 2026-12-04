import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { UserRole } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface UserActor {
  id: string;
  role: UserRole;
  schoolId: string | null;
}

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  private assertAdministrator(actor: UserActor) {
    if (
      actor.role !== UserRole.PLATFORM_SUPER_ADMIN &&
      actor.role !== UserRole.SCHOOL_ADMIN
    ) {
      throw new ForbiddenException('You cannot manage user accounts');
    }
  }

  private schoolAdminScope(actor: UserActor): string {
    if (actor.role !== UserRole.SCHOOL_ADMIN) {
      throw new ForbiddenException(
        'This operation requires a school administrator',
      );
    }

    if (!actor.schoolId) {
      throw new ForbiddenException('Your account has no school assignment');
    }

    return actor.schoolId;
  }

  async findAll(actor: UserActor, schoolId?: string, search?: string) {
    this.assertAdministrator(actor);

    let scopedSchoolId = schoolId;

    if (actor.role === UserRole.SCHOOL_ADMIN) {
      const ownSchoolId = this.schoolAdminScope(actor);

      if (schoolId && schoolId !== ownSchoolId) {
        throw new ForbiddenException('You cannot view another school users');
      }

      scopedSchoolId = ownSchoolId;
    }

    return this.prisma.user.findMany({
      where: {
        ...(scopedSchoolId ? { schoolId: scopedSchoolId } : {}),
        ...(search?.trim()
          ? {
              OR: [
                { name: { contains: search.trim(), mode: 'insensitive' } },
                { email: { contains: search.trim(), mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        schoolId: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
        assignments: {
          select: {
            library: {
              select: {
                id: true,
                name: true,
                code: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(userId: string, actor: UserActor) {
    this.assertAdministrator(actor);

    const schoolId =
      actor.role === UserRole.SCHOOL_ADMIN
        ? this.schoolAdminScope(actor)
        : undefined;

    const user = await this.prisma.user.findFirst({
      where: {
        id: userId,
        ...(schoolId ? { schoolId } : {}),
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        schoolId: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
        assignments: {
          select: {
            library: {
              select: {
                id: true,
                name: true,
                code: true,
              },
            },
          },
        },
      },
    });

    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async updateStatus(userId: string, isActive: boolean, actor: UserActor) {
    this.assertAdministrator(actor);

    if (userId === actor.id && !isActive) {
      throw new BadRequestException('You cannot deactivate your own account');
    }

    const schoolId =
      actor.role === UserRole.SCHOOL_ADMIN
        ? this.schoolAdminScope(actor)
        : undefined;

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const target = await tx.user.findFirst({
            where: {
              id: userId,
              ...(schoolId ? { schoolId } : {}),
            },
            select: {
              id: true,
              role: true,
              schoolId: true,
              isActive: true,
            },
          });

          if (!target) throw new NotFoundException('User not found');

          if (
            actor.role === UserRole.SCHOOL_ADMIN &&
            target.role === UserRole.SCHOOL_ADMIN
          ) {
            throw new ForbiddenException(
              'School administrators cannot change another school administrator account',
            );
          }

          if (!isActive && target.isActive) {
            if (target.role === UserRole.SCHOOL_ADMIN && target.schoolId) {
              const count = await tx.user.count({
                where: {
                  schoolId: target.schoolId,
                  role: UserRole.SCHOOL_ADMIN,
                  isActive: true,
                },
              });

              if (count <= 1) {
                throw new BadRequestException(
                  'The last active school administrator cannot be deactivated',
                );
              }
            }

            if (target.role === UserRole.PLATFORM_SUPER_ADMIN) {
              const count = await tx.user.count({
                where: {
                  role: UserRole.PLATFORM_SUPER_ADMIN,
                  isActive: true,
                },
              });

              if (count <= 1) {
                throw new BadRequestException(
                  'The last active platform administrator cannot be deactivated',
                );
              }
            }
          }

          return tx.user.update({
            where: { id: userId },
            data: { isActive },
            select: {
              id: true,
              name: true,
              email: true,
              isActive: true,
              updatedAt: true,
            },
          });
        },
        { isolationLevel: 'Serializable' },
      );
    } catch (error) {
      if ((error as { code?: string }).code === 'P2034') {
        throw new ConflictException(
          'The administrator status changed concurrently. Please retry the operation.',
        );
      }

      throw error;
    }
  }
}
