import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  BookCopyStatus,
  BorrowRequestStatus,
  Prisma,
  SchoolStatus,
  UserRole,
  WaitlistStatus,
} from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateWaitlistDto } from './dto/create-waitlist.dto';
import { NotifyWaitlistDto } from './dto/notify-waitlist.dto';

export interface WaitlistActor {
  id: string;
  role: UserRole;
  schoolId: string | null;
}

@Injectable()
export class WaitlistsService {
  constructor(private readonly prisma: PrismaService) {}

  private getSchoolScope(actor: WaitlistActor): string | undefined {
    if (actor.role === UserRole.PLATFORM_SUPER_ADMIN) {
      return undefined;
    }

    if (!actor.schoolId) {
      throw new ForbiddenException('Your account is not assigned to a school');
    }

    return actor.schoolId;
  }

  private assertBorrower(actor: WaitlistActor): void {
    if (actor.role !== UserRole.STUDENT && actor.role !== UserRole.TEACHER) {
      throw new ForbiddenException(
        'Only students and teachers can join a waitlist',
      );
    }
  }

  private assertCanManage(actor: WaitlistActor): void {
    if (
      actor.role !== UserRole.PLATFORM_SUPER_ADMIN &&
      actor.role !== UserRole.SCHOOL_ADMIN &&
      actor.role !== UserRole.LIBRARIAN
    ) {
      throw new ForbiddenException('You cannot manage waitlists');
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
        'Waitlist operations are only allowed for active schools',
      );
    }
  }

  private async ensureBorrowerIsEligible(
    actor: WaitlistActor,
    schoolId: string,
  ): Promise<void> {
    const borrower = await this.prisma.user.findUnique({
      where: { id: actor.id },
      select: {
        id: true,
        schoolId: true,
        isActive: true,
        role: true,
      },
    });

    if (
      !borrower ||
      !borrower.isActive ||
      borrower.schoolId !== schoolId ||
      borrower.role !== actor.role
    ) {
      throw new ForbiddenException(
        'Your account is not eligible to use the waitlist',
      );
    }
  }

  private async getAccessibleLibrary(libraryId: string, actor: WaitlistActor) {
    const schoolId = this.getSchoolScope(actor);

    const library = await this.prisma.library.findFirst({
      where: {
        id: libraryId,
        ...(schoolId ? { schoolId } : {}),
        ...(actor.role === UserRole.LIBRARIAN
          ? {
              assignments: {
                some: {
                  userId: actor.id,
                  schoolId: schoolId!,
                },
              },
            }
          : {}),
      },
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

  private async getAccessibleEntry(entryId: string, actor: WaitlistActor) {
    const schoolId = this.getSchoolScope(actor);

    const entry = await this.prisma.waitlistEntry.findFirst({
      where: {
        id: entryId,
        ...(schoolId ? { schoolId } : {}),
        ...(actor.role === UserRole.STUDENT || actor.role === UserRole.TEACHER
          ? { borrowerId: actor.id }
          : {}),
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

    if (!entry) {
      throw new NotFoundException('Waitlist entry not found');
    }

    return entry;
  }

  async create(dto: CreateWaitlistDto, actor: WaitlistActor) {
    this.assertBorrower(actor);

    const schoolId = this.getSchoolScope(actor)!;

    await this.ensureSchoolIsActive(schoolId);
    await this.ensureBorrowerIsEligible(actor, schoolId);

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
          const availableCopy = await tx.bookCopy.findFirst({
            where: {
              schoolId,
              bookId: book.id,
              libraryId: library.id,
              status: BookCopyStatus.AVAILABLE,
            },
            select: {
              id: true,
            },
          });

          if (availableCopy) {
            throw new ConflictException(
              'This book currently has an available copy. Submit a borrow request instead',
            );
          }

          const existingRequest = await tx.borrowRequest.findFirst({
            where: {
              schoolId,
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
            select: {
              id: true,
            },
          });

          if (existingRequest) {
            throw new ConflictException(
              'You already have an active borrow request for this book at this library',
            );
          }

          const existingEntry = await tx.waitlistEntry.findFirst({
            where: {
              schoolId,
              borrowerId: actor.id,
              bookId: book.id,
              libraryId: library.id,
              status: {
                in: [WaitlistStatus.WAITING, WaitlistStatus.NOTIFIED],
              },
            },
            select: {
              id: true,
            },
          });

          if (existingEntry) {
            throw new ConflictException(
              'You are already on the active waitlist for this book',
            );
          }

          const lastPosition = await tx.waitlistEntry.aggregate({
            where: {
              schoolId,
              libraryId: library.id,
              bookId: book.id,
            },
            _max: {
              position: true,
            },
          });

          const nextPosition = (lastPosition._max.position ?? 0) + 1;

          return tx.waitlistEntry.create({
            data: {
              schoolId,
              borrowerId: actor.id,
              bookId: book.id,
              libraryId: library.id,
              position: nextPosition,
              status: WaitlistStatus.WAITING,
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

  async findMine(actor: WaitlistActor) {
    this.assertBorrower(actor);

    const schoolId = this.getSchoolScope(actor)!;

    return this.prisma.waitlistEntry.findMany({
      where: {
        schoolId,
        borrowerId: actor.id,
      },
      orderBy: {
        joinedAt: 'desc',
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

  async findAll(actor: WaitlistActor, requestedSchoolId?: string) {
    this.assertCanManage(actor);

    const schoolId = this.getSchoolScope(actor);

    if (schoolId && requestedSchoolId && schoolId !== requestedSchoolId) {
      throw new ForbiddenException(
        'You cannot view waitlists from another school',
      );
    }

    const effectiveSchoolId = schoolId ?? requestedSchoolId;

    return this.prisma.waitlistEntry.findMany({
      where: {
        ...(effectiveSchoolId ? { schoolId: effectiveSchoolId } : {}),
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
      orderBy: [
        { schoolId: 'asc' },
        { libraryId: 'asc' },
        { bookId: 'asc' },
        { position: 'asc' },
      ],
      include: {
        borrower: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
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

  async cancel(entryId: string, actor: WaitlistActor) {
    this.assertBorrower(actor);

    const entry = await this.getAccessibleEntry(entryId, actor);

    if (
      entry.status !== WaitlistStatus.WAITING &&
      entry.status !== WaitlistStatus.NOTIFIED
    ) {
      throw new ConflictException(
        'Only waiting or notified entries can be cancelled',
      );
    }

    await this.ensureSchoolIsActive(entry.schoolId);

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const result = await tx.waitlistEntry.updateMany({
            where: {
              id: entry.id,
              schoolId: entry.schoolId,
              borrowerId: actor.id,
              status: {
                in: [WaitlistStatus.WAITING, WaitlistStatus.NOTIFIED],
              },
            },
            data: {
              status: WaitlistStatus.CANCELLED,
              expiresAt: null,
            },
          });

          if (result.count !== 1) {
            throw new ConflictException(
              'This waitlist entry has already changed',
            );
          }

          return tx.waitlistEntry.findFirstOrThrow({
            where: {
              id: entry.id,
              schoolId: entry.schoolId,
            },
            include: {
              book: true,
              library: true,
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

  async notify(entryId: string, dto: NotifyWaitlistDto, actor: WaitlistActor) {
    this.assertCanManage(actor);

    const entry = await this.getAccessibleEntry(entryId, actor);

    if (entry.status !== WaitlistStatus.WAITING) {
      throw new ConflictException('Only waiting entries can be notified');
    }

    await this.ensureSchoolIsActive(entry.schoolId);

    const expiresAt = new Date(dto.expiresAt);
    const now = new Date();

    if (Number.isNaN(expiresAt.getTime()) || expiresAt <= now) {
      throw new BadRequestException(
        'The offer expiry date must be in the future',
      );
    }

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          // Expire any previous notification whose deadline passed.
          await tx.waitlistEntry.updateMany({
            where: {
              schoolId: entry.schoolId,
              libraryId: entry.libraryId,
              bookId: entry.bookId,
              status: WaitlistStatus.NOTIFIED,
              expiresAt: {
                lte: now,
              },
            },
            data: {
              status: WaitlistStatus.EXPIRED,
            },
          });

          // Do not issue another offer while a previous offer is active.
          const activeOffer = await tx.waitlistEntry.findFirst({
            where: {
              schoolId: entry.schoolId,
              libraryId: entry.libraryId,
              bookId: entry.bookId,
              status: WaitlistStatus.NOTIFIED,
              expiresAt: {
                gt: now,
              },
            },
            select: {
              id: true,
            },
          });

          if (activeOffer) {
            throw new ConflictException(
              'Another borrower already has an active offer for this book',
            );
          }

          // Only the earliest waiting entry can receive an offer.
          const nextEntry = await tx.waitlistEntry.findFirst({
            where: {
              schoolId: entry.schoolId,
              libraryId: entry.libraryId,
              bookId: entry.bookId,
              status: WaitlistStatus.WAITING,
            },
            orderBy: {
              position: 'asc',
            },
            select: {
              id: true,
            },
          });

          if (!nextEntry || nextEntry.id !== entry.id) {
            throw new ConflictException(
              'Only the next borrower in the queue can be notified',
            );
          }

          const result = await tx.waitlistEntry.updateMany({
            where: {
              id: entry.id,
              schoolId: entry.schoolId,
              status: WaitlistStatus.WAITING,
            },
            data: {
              status: WaitlistStatus.NOTIFIED,
              notifiedAt: now,
              expiresAt,
            },
          });

          if (result.count !== 1) {
            throw new ConflictException(
              'This waitlist entry has already changed',
            );
          }

          return tx.waitlistEntry.findFirstOrThrow({
            where: {
              id: entry.id,
              schoolId: entry.schoolId,
            },
            include: {
              borrower: {
                select: {
                  id: true,
                  name: true,
                  email: true,
                },
              },
              book: true,
              library: true,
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

  async accept(entryId: string, actor: WaitlistActor) {
    this.assertBorrower(actor);

    const entry = await this.getAccessibleEntry(entryId, actor);

    if (entry.status !== WaitlistStatus.NOTIFIED) {
      throw new ConflictException(
        'Only notified waitlist entries can be accepted',
      );
    }

    await this.ensureSchoolIsActive(entry.schoolId);

    const now = new Date();

    if (!entry.expiresAt || entry.expiresAt <= now) {
      await this.prisma.waitlistEntry.updateMany({
        where: {
          id: entry.id,
          schoolId: entry.schoolId,
          borrowerId: actor.id,
          status: WaitlistStatus.NOTIFIED,
        },
        data: {
          status: WaitlistStatus.EXPIRED,
        },
      });

      throw new ConflictException('This waitlist offer has expired');
    }

    await this.ensureBorrowerIsEligible(actor, entry.schoolId);

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const currentEntry = await tx.waitlistEntry.findFirst({
            where: {
              id: entry.id,
              schoolId: entry.schoolId,
              borrowerId: actor.id,
              status: WaitlistStatus.NOTIFIED,
              expiresAt: {
                gt: now,
              },
            },
          });

          if (!currentEntry) {
            throw new ConflictException(
              'This waitlist offer is no longer available',
            );
          }

          const existingRequest = await tx.borrowRequest.findFirst({
            where: {
              schoolId: entry.schoolId,
              borrowerId: actor.id,
              bookId: entry.bookId,
              libraryId: entry.libraryId,
              status: {
                in: [
                  BorrowRequestStatus.PENDING,
                  BorrowRequestStatus.WAITLISTED,
                  BorrowRequestStatus.APPROVED,
                ],
              },
            },
            select: {
              id: true,
            },
          });

          if (existingRequest) {
            throw new ConflictException(
              'You already have an active borrow request for this book',
            );
          }

          const borrower = await tx.user.findUnique({
            where: {
              id: actor.id,
            },
            select: {
              id: true,
              schoolId: true,
              isActive: true,
              role: true,
            },
          });

          if (
            !borrower ||
            !borrower.isActive ||
            borrower.schoolId !== entry.schoolId ||
            borrower.role !== actor.role
          ) {
            throw new ForbiddenException(
              'Your account is no longer eligible to borrow books',
            );
          }

          const borrowRequest = await tx.borrowRequest.create({
            data: {
              schoolId: entry.schoolId,
              borrowerId: actor.id,
              bookId: entry.bookId,
              libraryId: entry.libraryId,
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

          const result = await tx.waitlistEntry.updateMany({
            where: {
              id: entry.id,
              schoolId: entry.schoolId,
              borrowerId: actor.id,
              status: WaitlistStatus.NOTIFIED,
              expiresAt: {
                gt: now,
              },
            },
            data: {
              status: WaitlistStatus.FULFILLED,
              borrowRequestId: borrowRequest.id,
            },
          });

          if (result.count !== 1) {
            throw new ConflictException(
              'This waitlist offer has already been accepted or expired',
            );
          }

          return {
            message:
              'Waitlist offer accepted. Your borrow request is now pending staff approval.',
            borrowRequest,
          };
        },
        {
          isolationLevel: 'Serializable',
        },
      );
    } catch (error) {
      this.handlePrismaError(error);
    }
  }

  async expire(entryId: string, actor: WaitlistActor) {
    this.assertCanManage(actor);

    const entry = await this.getAccessibleEntry(entryId, actor);

    if (entry.status !== WaitlistStatus.NOTIFIED) {
      throw new ConflictException('Only notified entries can be expired');
    }

    if (!entry.expiresAt || entry.expiresAt > new Date()) {
      throw new ConflictException('This offer has not reached its expiry date');
    }

    try {
      const result = await this.prisma.waitlistEntry.updateMany({
        where: {
          id: entry.id,
          schoolId: entry.schoolId,
          status: WaitlistStatus.NOTIFIED,
          expiresAt: {
            lte: new Date(),
          },
        },
        data: {
          status: WaitlistStatus.EXPIRED,
        },
      });

      if (result.count !== 1) {
        throw new ConflictException('This waitlist entry has already changed');
      }

      return this.prisma.waitlistEntry.findFirstOrThrow({
        where: {
          id: entry.id,
          schoolId: entry.schoolId,
        },
        include: {
          borrower: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
          book: true,
          library: true,
        },
      });
    } catch (error) {
      this.handlePrismaError(error);
    }
  }

  private handlePrismaError(error: unknown): never {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      throw new ConflictException(
        'A conflicting waitlist entry already exists',
      );
    }

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2034'
    ) {
      throw new ConflictException(
        'The waitlist changed during this operation. Please try again',
      );
    }

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2003'
    ) {
      throw new ConflictException(
        'The waitlist entry references an invalid or restricted record',
      );
    }

    throw error;
  }
}
