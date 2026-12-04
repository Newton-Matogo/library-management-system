import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, SchoolStatus, UserRole } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateBookDto } from './dto/create-book.dto';
import { UpdateBookDto } from './dto/update-book.dto';
import { QueryBooksDto } from './dto/query-books.dto';

export interface BookActor {
  id: string;
  role: UserRole;
  schoolId: string | null;
}

@Injectable()
export class BooksService {
  constructor(private readonly prisma: PrismaService) {}

  private getSchoolScope(actor: BookActor): string | undefined {
    if (actor.role === UserRole.PLATFORM_SUPER_ADMIN) {
      return undefined;
    }

    if (!actor.schoolId) {
      throw new ForbiddenException('Your account is not assigned to a school');
    }

    return actor.schoolId;
  }

  private assertCanManage(actor: BookActor): void {
    if (
      actor.role !== UserRole.PLATFORM_SUPER_ADMIN &&
      actor.role !== UserRole.SCHOOL_ADMIN &&
      actor.role !== UserRole.LIBRARIAN
    ) {
      throw new ForbiddenException('You cannot manage books');
    }
  }

  private async getAccessibleBook(bookId: string, actor: BookActor) {
    const schoolId = this.getSchoolScope(actor);

    const book = await this.prisma.book.findFirst({
      where: {
        id: bookId,
        ...(schoolId ? { schoolId } : {}),
      },
      select: {
        id: true,
        schoolId: true,
      },
    });

    if (!book) {
      throw new NotFoundException('Book not found');
    }

    return book;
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
        'Books can only be created for active schools',
      );
    }
  }

  private async ensureGenresBelongToSchool(
    db: Prisma.TransactionClient | PrismaService,
    schoolId: string,
    genreIds: string[],
  ): Promise<void> {
    const uniqueGenreIds = [...new Set(genreIds)];

    if (uniqueGenreIds.length === 0) {
      return;
    }

    const genres = await db.genre.findMany({
      where: {
        schoolId,
        id: {
          in: uniqueGenreIds,
        },
      },
      select: {
        id: true,
      },
    });

    if (genres.length !== uniqueGenreIds.length) {
      throw new BadRequestException(
        'One or more genres do not exist in this school',
      );
    }
  }

  private async ensureUniqueIsbn(
    schoolId: string,
    isbn: string | null | undefined,
    excludeBookId?: string,
  ): Promise<void> {
    if (!isbn) {
      return;
    }

    const existingBook = await this.prisma.book.findFirst({
      where: {
        schoolId,
        isbn: {
          equals: isbn,
          mode: 'insensitive',
        },
        ...(excludeBookId
          ? {
              id: {
                not: excludeBookId,
              },
            }
          : {}),
      },
      select: {
        id: true,
      },
    });

    if (existingBook) {
      throw new ConflictException(
        'A book with this ISBN already exists in this school',
      );
    }
  }

  private handlePrismaError(error: unknown): never {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      throw new ConflictException(
        'A book with this ISBN already exists in this school',
      );
    }

    throw error;
  }

  async create(dto: CreateBookDto, actor: BookActor) {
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

    const title = dto.title.trim();
    const author = dto.author.trim();
    const isbn = dto.isbn?.trim() || null;

    if (!title || !author) {
      throw new BadRequestException('Book title and author cannot be blank');
    }

    await this.ensureSchoolIsActive(schoolId);

    await this.ensureGenresBelongToSchool(
      this.prisma,
      schoolId,
      dto.genreIds ?? [],
    );

    await this.ensureUniqueIsbn(schoolId, isbn);

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          return tx.book.create({
            data: {
              schoolId,
              title,
              author,
              isbn,
              publisher: dto.publisher?.trim() || null,
              description: dto.description?.trim() || null,
              coverImage: dto.coverImage?.trim() || null,
              publishedAt: dto.publishedAt ? new Date(dto.publishedAt) : null,
              bookGenres: {
                create: (dto.genreIds ?? []).map((genreId) => ({
                  schoolId,
                  genre: {
                    connect: {
                      id_schoolId: {
                        id: genreId,
                        schoolId,
                      },
                    },
                  },
                })),
              },
            },
            include: {
              bookGenres: {
                include: {
                  genre: true,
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

  async findAll(dto: QueryBooksDto, actor: BookActor) {
    const schoolId = this.getSchoolScope(actor);

    const page = dto.page ?? 1;
    const limit = dto.limit ?? 10;
    const skip = (page - 1) * limit;

    const where: Prisma.BookWhereInput = {
      ...(schoolId ? { schoolId } : {}),
      ...(dto.title
        ? {
            title: {
              contains: dto.title.trim(),
              mode: 'insensitive',
            },
          }
        : {}),
      ...(dto.author
        ? {
            author: {
              contains: dto.author.trim(),
              mode: 'insensitive',
            },
          }
        : {}),
      ...(dto.isbn
        ? {
            isbn: {
              contains: dto.isbn.trim(),
              mode: 'insensitive',
            },
          }
        : {}),
      ...(dto.genreId
        ? {
            bookGenres: {
              some: {
                genreId: dto.genreId,
              },
            },
          }
        : {}),
      ...(dto.search
        ? {
            OR: [
              {
                title: {
                  contains: dto.search.trim(),
                  mode: 'insensitive',
                },
              },
              {
                author: {
                  contains: dto.search.trim(),
                  mode: 'insensitive',
                },
              },
              {
                isbn: {
                  contains: dto.search.trim(),
                  mode: 'insensitive',
                },
              },
            ],
          }
        : {}),
    };

    const [books, total] = await this.prisma.$transaction([
      this.prisma.book.findMany({
        where,
        skip,
        take: limit,
        orderBy: {
          title: 'asc',
        },
        include: {
          bookGenres: {
            include: {
              genre: true,
            },
          },
          _count: {
            select: {
              bookCopies: true,
            },
          },
        },
      }),
      this.prisma.book.count({
        where,
      }),
    ]);

    return {
      data: books,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(bookId: string, actor: BookActor) {
    const book = await this.getAccessibleBook(bookId, actor);

    return this.prisma.book.findUnique({
      where: {
        id: book.id,
      },
      include: {
        bookGenres: {
          include: {
            genre: true,
          },
        },
        _count: {
          select: {
            bookCopies: true,
            borrowRequests: true,
            waitlistEntries: true,
          },
        },
      },
    });
  }

  async update(bookId: string, dto: UpdateBookDto, actor: BookActor) {
    this.assertCanManage(actor);

    const book = await this.getAccessibleBook(bookId, actor);

    const data: Prisma.BookUpdateInput = {};

    if (dto.title !== undefined) {
      const title = dto.title.trim();

      if (!title) {
        throw new BadRequestException('Book title cannot be blank');
      }

      data.title = title;
    }

    if (dto.author !== undefined) {
      const author = dto.author.trim();

      if (!author) {
        throw new BadRequestException('Book author cannot be blank');
      }

      data.author = author;
    }

    if (dto.isbn !== undefined) {
      data.isbn = dto.isbn.trim() || null;

      await this.ensureUniqueIsbn(book.schoolId, data.isbn, book.id);
    }

    if (dto.publisher !== undefined) {
      data.publisher = dto.publisher.trim() || null;
    }

    if (dto.description !== undefined) {
      data.description = dto.description.trim() || null;
    }

    if (dto.coverImage !== undefined) {
      data.coverImage = dto.coverImage.trim() || null;
    }

    if (dto.publishedAt !== undefined) {
      data.publishedAt = new Date(dto.publishedAt);
    }

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          if (dto.genreIds !== undefined) {
            await this.ensureGenresBelongToSchool(
              tx,
              book.schoolId,
              dto.genreIds,
            );

            await tx.bookGenre.deleteMany({
              where: {
                schoolId: book.schoolId,
                bookId: book.id,
              },
            });

            if (dto.genreIds.length > 0) {
              await tx.bookGenre.createMany({
                data: dto.genreIds.map((genreId) => ({
                  schoolId: book.schoolId,
                  bookId: book.id,
                  genreId,
                })),
              });
            }
          }

          return tx.book.update({
            where: {
              id: book.id,
            },
            data,
            include: {
              bookGenres: {
                include: {
                  genre: true,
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

  async remove(bookId: string, actor: BookActor) {
    this.assertCanManage(actor);

    const book = await this.getAccessibleBook(bookId, actor);

    try {
      await this.prisma.$transaction(
        async (tx) => {
          const [copyCount, borrowRequestCount, waitlistCount] =
            await Promise.all([
              tx.bookCopy.count({
                where: {
                  schoolId: book.schoolId,
                  bookId: book.id,
                },
              }),
              tx.borrowRequest.count({
                where: {
                  schoolId: book.schoolId,
                  bookId: book.id,
                },
              }),
              tx.waitlistEntry.count({
                where: {
                  schoolId: book.schoolId,
                  bookId: book.id,
                },
              }),
            ]);

          if (copyCount > 0 || borrowRequestCount > 0 || waitlistCount > 0) {
            throw new ConflictException(
              'This book has inventory or borrowing records and cannot be deleted',
            );
          }

          await tx.book.delete({
            where: {
              id: book.id,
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
          'The book changed during deletion. Please try again',
        );
      }

      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2003'
      ) {
        throw new ConflictException(
          'This book has related records and cannot be deleted',
        );
      }

      throw error;
    }

    return {
      message: 'Book deleted successfully',
    };
  }
}
