import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  BookCopyStatus,
  LoanStatus,
  Prisma,
  SchoolStatus,
  UserRole,
} from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateBookCopyDto } from './dto/create-book-copy.dto';
import { UpdateBookCopyDto } from './dto/update-book-copy.dto';
import { QueryBookCopiesDto } from './dto/query-book-copies.dto';

export interface BookActor {
  id: string;
  role: UserRole;
  schoolId: string | null;
}

@Injectable()
export class BookCopiesService {
  constructor(private readonly prisma: PrismaService) {}

  private getSchoolScope(actor: BookActor): string | undefined {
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

  private assertCanManage(actor: BookActor): void {
    if (
      actor.role !== UserRole.PLATFORM_SUPER_ADMIN &&
      actor.role !== UserRole.SCHOOL_ADMIN &&
      actor.role !== UserRole.LIBRARIAN
    ) {
      throw new ForbiddenException(
        'You cannot manage book inventory',
      );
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
        'Inventory can only be managed for active schools',
      );
    }
  }

  private async getAccessibleLibrary(
    libraryId: string,
    actor: BookActor,
  ) {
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

  private async getAccessibleCopy(
    copyId: string,
    actor: BookActor,
  ) {
    const schoolId = this.getSchoolScope(actor);

    const copy = await this.prisma.bookCopy.findFirst({
      where: {
        id: copyId,
        ...(schoolId ? { schoolId } : {}),
      },
      select: {
        id: true,
        schoolId: true,
        bookId: true,
        libraryId: true,
        barcode: true,
        status: true,
      },
    });

    if (!copy) {
      throw new NotFoundException('Book copy not found');
    }

    await this.getAccessibleLibrary(copy.libraryId, actor);

    return copy;
  }

  async create(dto: CreateBookCopyDto, actor: BookActor) {
    this.assertCanManage(actor);

    const barcode = dto.barcode.trim();

    if (!barcode) {
      throw new BadRequestException('Barcode cannot be blank');
    }

    const library = await this.getAccessibleLibrary(
      dto.libraryId,
      actor,
    );

    const schoolId = library.schoolId;

    await this.ensureSchoolIsActive(schoolId);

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
        'The selected book does not exist in this school',
      );
    }

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          return tx.bookCopy.create({
            data: {
              schoolId,
              bookId: book.id,
              libraryId: library.id,
              barcode,
              status: BookCopyStatus.AVAILABLE,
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

  async findAll(dto: QueryBookCopiesDto, actor: BookActor) {
    this.assertCanManage(actor);

    const schoolId = this.getSchoolScope(actor);

    const page = dto.page ?? 1;
    const limit = dto.limit ?? 10;
    const skip = (page - 1) * limit;

    let assignedLibraryIds: string[] | undefined;

    if (actor.role === UserRole.LIBRARIAN) {
      const libraries = await this.prisma.library.findMany({
        where: {
          schoolId: schoolId!,
          assignments: {
            some: {
              userId: actor.id,
              schoolId: schoolId!,
            },
          },
        },
        select: {
          id: true,
        },
      });

      assignedLibraryIds = libraries.map((library) => library.id);
    }

    const where: Prisma.BookCopyWhereInput = {
      ...(schoolId ? { schoolId } : {}),
      ...(assignedLibraryIds
        ? {
            libraryId: {
              in: assignedLibraryIds,
            },
          }
        : {}),
      ...(dto.barcode
        ? {
            barcode: {
              contains: dto.barcode.trim(),
              mode: 'insensitive',
            },
          }
        : {}),
      ...(dto.bookId ? { bookId: dto.bookId } : {}),
      ...(dto.libraryId ? { libraryId: dto.libraryId } : {}),
      ...(dto.status ? { status: dto.status } : {}),
    };

    const [copies, total] = await this.prisma.$transaction([
      this.prisma.bookCopy.findMany({
        where,
        skip,
        take: limit,
        orderBy: {
          createdAt: 'desc',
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
      }),
      this.prisma.bookCopy.count({
        where,
      }),
    ]);

    return {
      data: copies,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(copyId: string, actor: BookActor) {
    this.assertCanManage(actor);

    const copy = await this.getAccessibleCopy(copyId, actor);

    return this.prisma.bookCopy.findUnique({
      where: {
        id: copy.id,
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
        _count: {
          select: {
            loans: true,
          },
        },
      },
    });
  }

  async update(
    copyId: string,
    dto: UpdateBookCopyDto,
    actor: BookActor,
  ) {
    this.assertCanManage(actor);

    const copy = await this.getAccessibleCopy(copyId, actor);

    const data: Prisma.BookCopyUpdateInput = {};

    if (dto.barcode !== undefined) {
      const barcode = dto.barcode.trim();

      if (!barcode) {
        throw new BadRequestException(
          'Barcode cannot be blank',
        );
      }

      data.barcode = barcode;
    }

    if (dto.status !== undefined) {
      if (dto.status === BookCopyStatus.BORROWED) {
        throw new ConflictException(
          'Only the borrowing workflow can mark a copy as borrowed',
        );
      }

      if (
        copy.status === BookCopyStatus.BORROWED ||
        copy.status === BookCopyStatus.LOST
      ) {
        throw new ConflictException(
          'This copy status can only be changed through the appropriate borrowing or return workflow',
        );
      }

      const allowedTransitions: Record<
        BookCopyStatus,
        BookCopyStatus[]
      > = {
        AVAILABLE: [
          BookCopyStatus.DAMAGED,
          BookCopyStatus.UNDER_MAINTENANCE,
          BookCopyStatus.LOST,
        ],
        DAMAGED: [
          BookCopyStatus.AVAILABLE,
          BookCopyStatus.UNDER_MAINTENANCE,
          BookCopyStatus.LOST,
        ],
        UNDER_MAINTENANCE: [
          BookCopyStatus.AVAILABLE,
          BookCopyStatus.DAMAGED,
          BookCopyStatus.LOST,
        ],
        BORROWED: [],
        LOST: [],
      };

      if (
        dto.status !== copy.status &&
        !allowedTransitions[copy.status].includes(dto.status)
      ) {
        throw new BadRequestException(
          `Cannot change copy status from ${copy.status} to ${dto.status}`,
        );
      }

      if (dto.status === BookCopyStatus.LOST) {
        const activeLoanCount = await this.prisma.loan.count({
          where: {
            schoolId: copy.schoolId,
            bookCopyId: copy.id,
            status: {
              in: [LoanStatus.ACTIVE, LoanStatus.OVERDUE],
            },
          },
        });

        if (activeLoanCount > 0) {
          throw new ConflictException(
            'A copy with an active or overdue loan cannot be marked as lost through inventory management',
          );
        }
      }

      data.status = dto.status;
    }

    if (Object.keys(data).length === 0) {
      throw new BadRequestException(
        'No valid update fields were provided',
      );
    }

    try {
      return await this.prisma.bookCopy.update({
        where: {
          id: copy.id,
        },
        data,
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
    } catch (error) {
      this.handlePrismaError(error);
    }
  }

  async remove(copyId: string, actor: BookActor) {
    this.assertCanManage(actor);

    const copy = await this.getAccessibleCopy(copyId, actor);

    try {
      await this.prisma.$transaction(
        async (tx) => {
          const loanCount = await tx.loan.count({
            where: {
              schoolId: copy.schoolId,
              bookCopyId: copy.id,
            },
          });

          if (loanCount > 0) {
            throw new ConflictException(
              'This book copy has loan history and cannot be deleted',
            );
          }

          await tx.bookCopy.delete({
            where: {
              id: copy.id,
            },
          });
        },
        {
          isolationLevel: 'Serializable',
        },
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2034'
      ) {
        throw new ConflictException(
          'The book copy changed during deletion. Please try again',
        );
      }

      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2003'
      ) {
        throw new ConflictException(
          'This book copy has related records and cannot be deleted',
        );
      }

      throw error;
    }

    return {
      message: 'Book copy deleted successfully',
    };
  }

  private handlePrismaError(error: unknown): never {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      throw new ConflictException(
        'A book copy with this barcode already exists in this school',
      );
    }

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2034'
    ) {
      throw new ConflictException(
        'The inventory record changed during this operation. Please try again',
      );
    }

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2003'
    ) {
      throw new ConflictException(
        'The book copy references an invalid or restricted record',
      );
    }

    throw error;
  }
}
