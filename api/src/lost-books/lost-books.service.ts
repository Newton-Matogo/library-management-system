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
  LostBookReportStatus,
  Prisma,
  SchoolStatus,
  UserRole,
} from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateLostBookReportDto } from './dto/create-lost-book-report.dto';
import { QueryLostBookReportsDto } from './dto/query-lost-book-reports.dto';

export interface LostBookActor {
  id: string;
  role: UserRole;
  schoolId: string | null;
}

@Injectable()
export class LostBooksService {
  constructor(private readonly prisma: PrismaService) {}

  private assertCanReport(actor: LostBookActor): void {
    if (
      actor.role !== UserRole.SCHOOL_ADMIN &&
      actor.role !== UserRole.LIBRARIAN
    ) {
      throw new ForbiddenException('You cannot report lost books');
    }

    if (!actor.schoolId) {
      throw new ForbiddenException('Your account is not assigned to a school');
    }
  }

  async findAll(dto: QueryLostBookReportsDto, actor: LostBookActor) {
    if (
      actor.role !== UserRole.PLATFORM_SUPER_ADMIN &&
      actor.role !== UserRole.SCHOOL_ADMIN &&
      actor.role !== UserRole.LIBRARIAN
    ) {
      throw new ForbiddenException('You cannot view lost-book reports');
    }

    const schoolId =
      actor.role === UserRole.PLATFORM_SUPER_ADMIN ? undefined : actor.schoolId;

    if (!schoolId && actor.role !== UserRole.PLATFORM_SUPER_ADMIN) {
      throw new ForbiddenException('Your account is not assigned to a school');
    }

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

    const where: Prisma.LostBookReportWhereInput = {
      ...(schoolId ? { schoolId } : {}),
      ...(dto.bookCopyId ? { bookCopyId: dto.bookCopyId } : {}),
      ...(dto.loanId ? { loanId: dto.loanId } : {}),
      ...(dto.status ? { status: dto.status } : {}),
      ...(dto.libraryId || assignedLibraryIds
        ? {
            AND: [
              ...(dto.libraryId
                ? [
                    {
                      bookCopy: {
                        is: {
                          libraryId: dto.libraryId,
                        },
                      },
                    },
                  ]
                : []),
              ...(assignedLibraryIds
                ? [
                    {
                      bookCopy: {
                        is: {
                          libraryId: {
                            in: assignedLibraryIds,
                          },
                        },
                      },
                    },
                  ]
                : []),
            ],
          }
        : {}),
    };

    const [reports, total] = await this.prisma.$transaction([
      this.prisma.lostBookReport.findMany({
        where,
        skip,
        take: limit,
        orderBy: {
          createdAt: 'desc',
        },
        include: {
          bookCopy: {
            include: {
              book: true,
              library: true,
            },
          },
          loan: {
            include: {
              borrower: {
                select: {
                  id: true,
                  name: true,
                  email: true,
                },
              },
            },
          },
          reportedBy: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
      }),
      this.prisma.lostBookReport.count({
        where,
      }),
    ]);

    return {
      data: reports,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(reportId: string, actor: LostBookActor) {
    if (
      actor.role !== UserRole.PLATFORM_SUPER_ADMIN &&
      actor.role !== UserRole.SCHOOL_ADMIN &&
      actor.role !== UserRole.LIBRARIAN
    ) {
      throw new ForbiddenException('You cannot view lost-book reports');
    }

    const schoolId =
      actor.role === UserRole.PLATFORM_SUPER_ADMIN ? undefined : actor.schoolId;

    if (!schoolId && actor.role !== UserRole.PLATFORM_SUPER_ADMIN) {
      throw new ForbiddenException('Your account is not assigned to a school');
    }

    const report = await this.prisma.lostBookReport.findFirst({
      where: {
        id: reportId,
        ...(schoolId ? { schoolId } : {}),
      },
      include: {
        bookCopy: {
          include: {
            book: true,
            library: true,
          },
        },
        loan: {
          include: {
            borrower: {
              select: {
                id: true,
                name: true,
                email: true,
              },
            },
          },
        },
        reportedBy: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        fine: {
          include: {
            payments: true,
          },
        },
      },
    });

    if (!report) {
      throw new NotFoundException('Lost-book report not found');
    }

    if (actor.role === UserRole.LIBRARIAN) {
      const assignment = await this.prisma.libraryAssignment.findFirst({
        where: {
          userId: actor.id,
          libraryId: report.bookCopy.libraryId,
          schoolId: schoolId!,
        },
        select: {
          id: true,
        },
      });

      if (!assignment) {
        throw new NotFoundException('Lost-book report not found');
      }
    }

    return report;
  }

  async create(actor: LostBookActor, dto: CreateLostBookReportDto) {
    this.assertCanReport(actor);

    const schoolId = actor.schoolId!;

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const reporter = await tx.user.findFirst({
            where: {
              id: actor.id,
              schoolId,
              role: actor.role,
              isActive: true,
            },
            select: {
              id: true,
            },
          });

          if (!reporter) {
            throw new ForbiddenException(
              'Your account is inactive or not authorized to report lost books',
            );
          }

          const school = await tx.school.findUnique({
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
            throw new ForbiddenException(
              'Lost books can only be reported for active schools',
            );
          }

          const bookCopy = await tx.bookCopy.findFirst({
            where: {
              id: dto.bookCopyId,
              schoolId,
            },
            include: {
              book: true,
              library: true,
            },
          });

          if (!bookCopy) {
            throw new NotFoundException('Book copy not found in your school');
          }

          if (actor.role === UserRole.LIBRARIAN) {
            const assignment = await tx.libraryAssignment.findFirst({
              where: {
                userId: actor.id,
                libraryId: bookCopy.libraryId,
                schoolId,
              },
              select: {
                id: true,
              },
            });

            if (!assignment) {
              throw new ForbiddenException(
                'You are not assigned to this library',
              );
            }
          }

          if (
            bookCopy.status !== BookCopyStatus.AVAILABLE &&
            bookCopy.status !== BookCopyStatus.BORROWED
          ) {
            throw new ConflictException(
              'Only available or borrowed book copies can be reported lost',
            );
          }

          const existingReport = await tx.lostBookReport.findFirst({
            where: {
              schoolId,
              bookCopyId: bookCopy.id,
              status: {
                not: LostBookReportStatus.RESOLVED,
              },
            },
            select: {
              id: true,
            },
          });

          if (existingReport) {
            throw new ConflictException(
              'An unresolved lost-book report already exists for this copy',
            );
          }

          const activeLoans = await tx.loan.findMany({
            where: {
              schoolId,
              bookCopyId: bookCopy.id,
              status: {
                in: [LoanStatus.ACTIVE, LoanStatus.OVERDUE],
              },
            },
            select: {
              id: true,
              status: true,
            },
          });

          if (activeLoans.length > 1) {
            throw new ConflictException(
              'Multiple active loans exist for this copy. Please resolve the loan records first',
            );
          }

          const loan = activeLoans[0] ?? null;

          if (bookCopy.status === BookCopyStatus.BORROWED && !loan) {
            throw new ConflictException(
              'This copy is marked borrowed but has no active loan',
            );
          }

          if (bookCopy.status === BookCopyStatus.AVAILABLE && loan) {
            throw new ConflictException(
              'This copy has an active loan but is marked available',
            );
          }

          const report = await tx.lostBookReport.create({
            data: {
              schoolId,
              bookCopyId: bookCopy.id,
              loanId: loan?.id ?? null,
              reportedById: reporter.id,
              description: dto.description?.trim() || null,
              notes: dto.notes?.trim() || null,
            },
            include: {
              bookCopy: {
                include: {
                  book: true,
                  library: true,
                },
              },
              loan: {
                include: {
                  borrower: {
                    select: {
                      id: true,
                      name: true,
                      email: true,
                    },
                  },
                },
              },
            },
          });

          const copyUpdate = await tx.bookCopy.updateMany({
            where: {
              id: bookCopy.id,
              schoolId,
              status: bookCopy.status,
            },
            data: {
              status: BookCopyStatus.LOST,
            },
          });

          if (copyUpdate.count !== 1) {
            throw new ConflictException(
              'The book copy changed while the report was being created. Please try again',
            );
          }

          if (loan) {
            const loanUpdate = await tx.loan.updateMany({
              where: {
                id: loan.id,
                schoolId,
                status: {
                  in: [LoanStatus.ACTIVE, LoanStatus.OVERDUE],
                },
              },
              data: {
                status: LoanStatus.LOST,
              },
            });

            if (loanUpdate.count !== 1) {
              throw new ConflictException(
                'The associated loan changed while the report was being created. Please try again',
              );
            }
          }

          return tx.lostBookReport.findUniqueOrThrow({
            where: {
              id: report.id,
            },
            include: {
              bookCopy: {
                include: {
                  book: true,
                  library: true,
                },
              },
              loan: {
                include: {
                  borrower: {
                    select: {
                      id: true,
                      name: true,
                      email: true,
                    },
                  },
                },
              },
            },
          });

          return report;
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
          'The lost-book report could not be created because the records changed. Please try again',
        );
      }

      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2003'
      ) {
        throw new BadRequestException(
          'The report references an invalid record',
        );
      }

      throw error;
    }
  }
}
