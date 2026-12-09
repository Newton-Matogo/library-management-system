import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  BorrowRequestStatus,
  Prisma,
  SchoolStatus,
  UserRole,
} from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateBorrowRequestDto } from './dto/create-borrow-request.dto';
import { RejectBorrowRequestDto } from './dto/reject-borrow-request.dto';

export interface BorrowRequestActor {
  id: string;
  role: UserRole;
  schoolId: string | null;
}

@Injectable()
export class BorrowRequestsService {
  constructor(private readonly prisma: PrismaService) {}

  private getSchoolScope(actor: BorrowRequestActor): string | undefined {
    if (actor.role === UserRole.PLATFORM_SUPER_ADMIN) {
      return undefined;
    }

    if (!actor.schoolId) {
      throw new ForbiddenException('Your account is not assigned to a school');
    }

    return actor.schoolId;
  }

  private assertBorrower(actor: BorrowRequestActor): void {
    if (actor.role !== UserRole.STUDENT && actor.role !== UserRole.TEACHER) {
      throw new ForbiddenException(
        'Only students and teachers can submit borrow requests',
      );
    }
  }

  private assertCanReview(actor: BorrowRequestActor): void {
    if (
      actor.role !== UserRole.PLATFORM_SUPER_ADMIN &&
      actor.role !== UserRole.SCHOOL_ADMIN &&
      actor.role !== UserRole.LIBRARIAN
    ) {
      throw new ForbiddenException('You cannot review borrow requests');
    }
  }

  private async ensureSchoolIsActive(schoolId: string): Promise<void> {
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
        'Borrow requests are only allowed for active schools',
      );
    }
  }

  async create(dto: CreateBorrowRequestDto, actor: BorrowRequestActor) {
    this.assertBorrower(actor);

    const schoolId = this.getSchoolScope(actor);

    await this.ensureSchoolIsActive(schoolId!);

    const borrower = await this.prisma.user.findUnique({
      where: { id: actor.id },
      select: {
        id: true,
        schoolId: true,
        isActive: true,
        role: true,
      },
    });

    if (!borrower || !borrower.isActive || borrower.schoolId !== schoolId) {
      throw new ForbiddenException(
        'Your account is not eligible to submit borrow requests',
      );
    }

    const library = await this.prisma.library.findFirst({
      where: {
        id: dto.libraryId,
        schoolId,
      },
      select: {
        id: true,
        schoolId: true,
      },
    });

    if (!library) {
      throw new BadRequestException(
        'The selected library does not belong to your school',
      );
    }

    const book = await this.prisma.book.findFirst({
      where: {
        id: dto.bookId,
        schoolId,
      },
      select: {
        id: true,
      },
    });

    if (!book) {
      throw new BadRequestException(
        'The selected book does not belong to your school',
      );
    }

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const existingRequest = await tx.borrowRequest.findFirst({
            where: {
              schoolId: schoolId!,
              borrowerId: actor.id,
              bookId: book.id,
              libraryId: library.id,
              status: {
                in: [
                  BorrowRequestStatus.PENDING,
                  BorrowRequestStatus.WAITLISTED,
                  BorrowRequestStatus.APPROVED,
                ],
              },
            },
          });

          if (existingRequest) {
            throw new ConflictException(
              'You already have an active request for this book at this library',
            );
          }

          return tx.borrowRequest.create({
            data: {
              schoolId: schoolId!,
              borrowerId: actor.id,
              bookId: book.id,
              libraryId: library.id,
              status: BorrowRequestStatus.PENDING,
            },
            include: {
              book: {
                select: {
                  id: true,
                  title: true,
                  author: true,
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
        },
        {
          isolationLevel: 'Serializable',
        },
      );
    } catch (error) {
      this.handlePrismaError(error);
    }
  }

  async findMine(actor: BorrowRequestActor) {
    this.assertBorrower(actor);

    const schoolId = this.getSchoolScope(actor);

    return this.prisma.borrowRequest.findMany({
      where: {
        schoolId,
        borrowerId: actor.id,
      },
      orderBy: {
        requestedAt: 'desc',
      },
      include: {
        book: {
          select: {
            id: true,
            title: true,
            author: true,
            isbn: true,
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
  }

  async findAll(actor: BorrowRequestActor, requestedSchoolId?: string) {
    this.assertCanReview(actor);

    const schoolId = this.getSchoolScope(actor);

    if (
      actor.role !== UserRole.PLATFORM_SUPER_ADMIN &&
      requestedSchoolId &&
      requestedSchoolId !== schoolId
    ) {
      throw new ForbiddenException(
        'You cannot view requests from another school',
      );
    }

    const where: Prisma.BorrowRequestWhereInput = {
      ...(schoolId ? { schoolId } : {}),
      ...(requestedSchoolId ? { schoolId: requestedSchoolId } : {}),
      ...(actor.role === UserRole.LIBRARIAN
        ? {
            library: {
              assignments: {
                some: {
                  userId: actor.id,
                  schoolId: schoolId!,
                },
              },
            },
          }
        : {}),
    };

    return this.prisma.borrowRequest.findMany({
      where,
      orderBy: {
        requestedAt: 'desc',
      },
      include: {
        borrower: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        book: {
          select: {
            id: true,
            title: true,
            author: true,
            isbn: true,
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
  }

  private async getAccessibleRequest(
    requestId: string,
    actor: BorrowRequestActor,
  ) {
    this.assertCanReview(actor);

    const schoolId = this.getSchoolScope(actor);

    const request = await this.prisma.borrowRequest.findFirst({
      where: {
        id: requestId,
        ...(schoolId ? { schoolId } : {}),
        ...(actor.role === UserRole.LIBRARIAN
          ? {
              library: {
                assignments: {
                  some: {
                    userId: actor.id,
                    schoolId: schoolId!,
                  },
                },
              },
            }
          : {}),
      },
      select: {
        id: true,
        schoolId: true,
        status: true,
      },
    });

    if (!request) {
      throw new NotFoundException('Borrow request not found');
    }

    return request;
  }

  async approve(requestId: string, actor: BorrowRequestActor) {
    const request = await this.getAccessibleRequest(requestId, actor);

    if (request.status !== BorrowRequestStatus.PENDING) {
      throw new ConflictException(
        'Only pending borrow requests can be approved',
      );
    }

    await this.ensureSchoolIsActive(request.schoolId);

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const result = await tx.borrowRequest.updateMany({
            where: {
              id: request.id,
              schoolId: request.schoolId,
              status: BorrowRequestStatus.PENDING,
            },
            data: {
              status: BorrowRequestStatus.APPROVED,
              reviewedAt: new Date(),
              reviewedById: actor.id,
              rejectionReason: null,
            },
          });

          if (result.count !== 1) {
            throw new ConflictException(
              'This request has already been reviewed',
            );
          }

          return tx.borrowRequest.findFirstOrThrow({
            where: {
              id: request.id,
              schoolId: request.schoolId,
            },
            include: {
              borrower: {
                select: {
                  id: true,
                  name: true,
                  email: true,
                },
              },
              book: {
                select: {
                  id: true,
                  title: true,
                  author: true,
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
        },
        {
          isolationLevel: 'Serializable',
        },
      );
    } catch (error) {
      this.handlePrismaError(error);
    }
  }

  async reject(
    requestId: string,
    dto: RejectBorrowRequestDto,
    actor: BorrowRequestActor,
  ) {
    const request = await this.getAccessibleRequest(requestId, actor);

    if (request.status !== BorrowRequestStatus.PENDING) {
      throw new ConflictException(
        'Only pending borrow requests can be rejected',
      );
    }

    await this.ensureSchoolIsActive(request.schoolId);

    const reason = dto.reason.trim();

    if (!reason) {
      throw new BadRequestException('A rejection reason is required');
    }

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const result = await tx.borrowRequest.updateMany({
            where: {
              id: request.id,
              schoolId: request.schoolId,
              status: BorrowRequestStatus.PENDING,
            },
            data: {
              status: BorrowRequestStatus.REJECTED,
              reviewedAt: new Date(),
              reviewedById: actor.id,
              rejectionReason: reason,
            },
          });

          if (result.count !== 1) {
            throw new ConflictException(
              'This request has already been reviewed',
            );
          }

          return tx.borrowRequest.findFirstOrThrow({
            where: {
              id: request.id,
              schoolId: request.schoolId,
            },
            include: {
              borrower: {
                select: {
                  id: true,
                  name: true,
                  email: true,
                },
              },
              book: {
                select: {
                  id: true,
                  title: true,
                  author: true,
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
        },
        {
          isolationLevel: 'Serializable',
        },
      );
    } catch (error) {
      this.handlePrismaError(error);
    }
  }

  private handlePrismaError(error: unknown): never {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2034'
    ) {
      throw new ConflictException(
        'The request changed during this operation. Please try again',
      );
    }

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2003'
    ) {
      throw new ConflictException(
        'The request references an invalid or restricted record',
      );
    }

    throw error;
  }
}
