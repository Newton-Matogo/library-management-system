import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import * as bcrypt from 'bcrypt';
import { SchoolStatus, UserRole } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { UserActor } from '../users/users.service';
import { CreateInvitationDto } from './dto/create-invitation.dto';

@Injectable()
export class InvitationsService {
  constructor(private readonly prisma: PrismaService) {}

  private hashToken(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }

  private schoolScope(actor: UserActor) {
    if (!actor.schoolId) {
      throw new ForbiddenException('Your account has no school assignment');
    }
    return actor.schoolId;
  }

  async create(dto: CreateInvitationDto, actor: UserActor) {
    let schoolId: string;

    if (actor.role === UserRole.PLATFORM_SUPER_ADMIN) {
      if (dto.role !== UserRole.SCHOOL_ADMIN || !dto.schoolId) {
        throw new ForbiddenException(
          'Platform administrators may invite school administrators only, and must specify a school',
        );
      }
      schoolId = dto.schoolId;
    } else if (actor.role === UserRole.SCHOOL_ADMIN) {
      if (
        dto.role !== UserRole.LIBRARIAN &&
        dto.role !== UserRole.TEACHER &&
        dto.role !== UserRole.STUDENT
      ) {
        throw new ForbiddenException('You cannot invite this role');
      }

      schoolId = this.schoolScope(actor);

      if (dto.schoolId && dto.schoolId !== schoolId) {
        throw new ForbiddenException(
          'You cannot invite users to another school',
        );
      }
    } else if (actor.role === UserRole.LIBRARIAN) {
      if (dto.role !== UserRole.TEACHER && dto.role !== UserRole.STUDENT) {
        throw new ForbiddenException(
          'Librarians may invite teachers and students only',
        );
      }

      schoolId = this.schoolScope(actor);

      const assignments = await this.prisma.libraryAssignment.count({
        where: {
          userId: actor.id,
          schoolId,
        },
      });

      if (assignments < 1) {
        throw new ForbiddenException(
          'You must be assigned to a library to invite users',
        );
      }

      if (dto.schoolId && dto.schoolId !== schoolId) {
        throw new ForbiddenException(
          'You cannot invite users to another school',
        );
      }
    } else {
      throw new ForbiddenException('You cannot create invitations');
    }

    if (
      actor.role !== UserRole.PLATFORM_SUPER_ADMIN &&
      dto.role === UserRole.SCHOOL_ADMIN
    ) {
      throw new ForbiddenException('You cannot invite this role');
    }

    const school = await this.prisma.school.findUnique({
      where: { id: schoolId },
      select: { id: true, status: true },
    });

    if (!school) throw new NotFoundException('School not found');
    if (school.status !== SchoolStatus.ACTIVE) {
      throw new BadRequestException('Invitations require an active school');
    }

    const email = dto.email.trim().toLowerCase();

    const existingUser = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });

    if (existingUser) {
      throw new ConflictException('This email already has an account');
    }

    const now = new Date();

    const existingInvitation = await this.prisma.invitation.findFirst({
      where: {
        schoolId,
        email,
        acceptedAt: null,
        revokedAt: null,
        expiresAt: { gt: now },
      },
      select: { id: true },
    });

    if (existingInvitation) {
      throw new ConflictException(
        'A pending invitation already exists for this email',
      );
    }

    const libraryIds = dto.libraryIds ?? [];

    if (dto.role === UserRole.LIBRARIAN) {
      if (libraryIds.length === 0) {
        throw new BadRequestException(
          'At least one library must be selected for a librarian',
        );
      }

      if (new Set(libraryIds).size !== libraryIds.length) {
        throw new BadRequestException('Duplicate library IDs are not allowed');
      }

      const libraries = await this.prisma.library.findMany({
        where: {
          id: { in: libraryIds },
          schoolId,
        },
        select: { id: true },
      });

      if (libraries.length !== libraryIds.length) {
        throw new BadRequestException(
          'Every selected library must belong to this school',
        );
      }
    } else if (libraryIds.length > 0) {
      throw new BadRequestException(
        'Library assignments can only be supplied for librarian invitations',
      );
    }

    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = this.hashToken(rawToken);
    const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);

    const invitation = await this.prisma.invitation.create({
      data: {
        schoolId,
        invitedById: actor.id,
        name: dto.name.trim(),
        email,
        role: dto.role,
        tokenHash,
        expiresAt,
        ...(libraryIds.length > 0
          ? {
              libraryLinks: {
                create: libraryIds.map((libraryId) => ({
                  library: {
                    connect: {
                      id_schoolId: {
                        id: libraryId,
                        schoolId,
                      },
                    },
                  },
                })),
              },
            }
          : {}),
      },
      select: {
        id: true,
        schoolId: true,
        name: true,
        email: true,
        role: true,
        expiresAt: true,
        createdAt: true,
        libraryLinks: {
          select: {
            library: {
              select: { id: true, name: true, code: true },
            },
          },
        },
      },
    });

    return {
      invitation,
      ...(process.env.NODE_ENV !== 'production'
        ? { invitationToken: rawToken }
        : {}),
      ...(process.env.NODE_ENV === 'production'
        ? {
            deliveryNotice:
              'Token delivery must be configured with an email provider before production invitations can be accepted.',
          }
        : {}),
    };
  }

  async findAll(actor: UserActor) {
    let where: Record<string, unknown>;

    if (actor.role === UserRole.PLATFORM_SUPER_ADMIN) {
      where = {};
    } else if (actor.role === UserRole.SCHOOL_ADMIN) {
      where = { schoolId: this.schoolScope(actor) };
    } else if (actor.role === UserRole.LIBRARIAN) {
      where = {
        schoolId: this.schoolScope(actor),
        invitedById: actor.id,
      };
    } else {
      throw new ForbiddenException('You cannot view invitations');
    }

    const invitations = await this.prisma.invitation.findMany({
      where: where as never,
      select: {
        id: true,
        schoolId: true,
        name: true,
        email: true,
        role: true,
        expiresAt: true,
        acceptedAt: true,
        revokedAt: true,
        createdAt: true,
        libraryLinks: {
          select: {
            library: {
              select: { id: true, name: true, code: true },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const now = new Date();

    return invitations.map((invitation) => ({
      ...invitation,
      status: invitation.acceptedAt
        ? 'ACCEPTED'
        : invitation.revokedAt
          ? 'REVOKED'
          : invitation.expiresAt <= now
            ? 'EXPIRED'
            : 'PENDING',
    }));
  }

  async revoke(invitationId: string, actor: UserActor) {
    let schoolId: string | undefined;

    if (actor.role === UserRole.PLATFORM_SUPER_ADMIN) {
      schoolId = undefined;
    } else if (
      actor.role === UserRole.SCHOOL_ADMIN ||
      actor.role === UserRole.LIBRARIAN
    ) {
      schoolId = this.schoolScope(actor);
    } else {
      throw new ForbiddenException('You cannot revoke invitations');
    }

    const now = new Date();

    const result = await this.prisma.invitation.updateMany({
      where: {
        id: invitationId,
        ...(schoolId ? { schoolId } : {}),
        ...(actor.role === UserRole.LIBRARIAN ? { invitedById: actor.id } : {}),
        acceptedAt: null,
        revokedAt: null,
        expiresAt: { gt: now },
      },
      data: { revokedAt: now },
    });

    if (result.count !== 1) {
      throw new ConflictException(
        'Invitation not found, already used, revoked, or expired',
      );
    }

    return this.prisma.invitation.findUnique({
      where: { id: invitationId },
      select: {
        id: true,
        email: true,
        role: true,
        revokedAt: true,
      },
    });
  }
  async accept(token: string, password: string) {
    const tokenHash = this.hashToken(token);
    const now = new Date();

    const invitation = await this.prisma.invitation.findUnique({
      where: { tokenHash },
      include: {
        libraryLinks: {
          select: {
            libraryId: true,
            schoolId: true,
          },
        },
        school: {
          select: { status: true },
        },
      },
    });

    if (!invitation) {
      throw new BadRequestException('Invalid or expired invitation');
    }

    if (
      invitation.acceptedAt ||
      invitation.revokedAt ||
      invitation.expiresAt <= now
    ) {
      throw new BadRequestException('This invitation is no longer valid');
    }

    if (invitation.school.status !== SchoolStatus.ACTIVE) {
      throw new BadRequestException('This school is not active');
    }

    if (
      invitation.role === UserRole.LIBRARIAN &&
      invitation.libraryLinks.length === 0
    ) {
      throw new BadRequestException(
        'This librarian invitation has no library assignment',
      );
    }

    if (Buffer.byteLength(password, 'utf8') > 72) {
      throw new BadRequestException(
        'Password must not exceed 72 bytes when encoded as UTF-8',
      );
    }

    const passwordHash = await bcrypt.hash(password, 12);

    try {
      const user = await this.prisma.$transaction(async (tx) => {
        const claimed = await tx.invitation.updateMany({
          where: {
            id: invitation.id,
            acceptedAt: null,
            revokedAt: null,
            expiresAt: { gt: new Date() },
          },
          data: { acceptedAt: new Date() },
        });

        if (claimed.count !== 1) {
          throw new ConflictException(
            'This invitation has already been used or is no longer valid',
          );
        }

        const createdUser = await tx.user.create({
          data: {
            schoolId: invitation.schoolId,
            name: invitation.name,
            email: invitation.email.trim().toLowerCase(),
            passwordHash,
            role: invitation.role,
          },
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            schoolId: true,
            isActive: true,
          },
        });

        if (invitation.role === UserRole.LIBRARIAN) {
          await tx.libraryAssignment.createMany({
            data: invitation.libraryLinks.map((link) => ({
              userId: createdUser.id,
              libraryId: link.libraryId,
              schoolId: link.schoolId,
            })),
          });
        }

        return createdUser;
      });

      return {
        message: 'Invitation accepted successfully. You can now sign in.',
        user,
      };
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') {
        throw new ConflictException('This email already has an account');
      }
      throw error;
    }
  }
}
