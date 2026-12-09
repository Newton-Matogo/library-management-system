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
  LoanStatus,
  Prisma,
  SchoolStatus,
  UserRole,
} from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { IssueLoanDto } from './dto/issue-loan.dto';

export interface LoanActor {
  id: string;
  role: UserRole;
  schoolId: string | null;
}

@Injectable()
export class LoansService {
  constructor(private readonly prisma: PrismaService) {}

  private assertCanManage(actor: LoanActor): void {
    if (
      actor.role !== UserRole.PLATFORM_SUPER_ADMIN &&
      actor.role !== UserRole.SCHOOL_ADMIN &&
      actor.role !== UserRole.LIBRARIAN
    ) {
      throw new ForbiddenException('You cannot manage loans');
    }
  }

  private getSchoolScope(
    actor: LoanActor,
    requestedSchoolId?: string,
  ): string | undefined {
    if (actor.role === UserRole.PLATFORM_SUPER_ADMIN) {
      return requestedSchoolId;
    }

    if (!actor.schoolId) {
      throw new ForbiddenException('Your account is not assigned to a school');
    }

    if (requestedSchoolId && requestedSchoolId !== actor.schoolId) {
      throw new ForbiddenException('You cannot access another school');
    }

    return actor.schoolId;
  }

  private async ensureActiveSchool(
    tx: Prisma.TransactionClient,
    schoolId: string,
  ): Promise<void> {
    const school = await tx.school.findUnique({
      where: { id: schoolId },
      select: { id: true, status: true },
    });

    if (!school) {
      throw new NotFoundException('School not found');
    }

    if (school.status !== SchoolStatus.ACTIVE) {
      throw new ForbiddenException('This school is not active');
    }
  }

  private async assertLibraryAccess(
    tx: Prisma.TransactionClient,
    actor: LoanActor,
    schoolId: string,
    libraryId: string,
  ): Promise<void> {
    if (actor.role !== UserRole.LIBRARIAN) {
      return;
    }

    const assignment = await tx.libraryAssignment.findFirst({
      where: {
        userId: actor.id,
        libraryId,
        schoolId,
      },
      select: { libraryId: true },
    });

    if (!assignment) {
      throw new ForbiddenException('You are not assigned to this library');
    }
  }

  private async getAccessibleLoan(
    tx: Prisma.TransactionClient,
    actor: LoanActor,
    loanId: string,
  ) {
    const schoolId = this.getSchoolScope(actor);

    const loan = await tx.loan.findFirst({
      where: {
        id: loanId,
        ...(schoolId ? { schoolId } : {}),
      },
      include: {
        borrower: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
          },
        },
        issuedBy: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        bookCopy: {
          include: {
            book: true,
            library: true,
          },
        },
        borrowRequest: true,
      },
    });

    if (!loan) {
      throw new NotFoundException('Loan not found');
    }

    if (
      actor.role !== UserRole.PLATFORM_SUPER_ADMIN &&
      actor.role !== UserRole.SCHOOL_ADMIN &&
      actor.role !== UserRole.LIBRARIAN
    ) {
      if (loan.borrowerId !== actor.id) {
        throw new ForbiddenException('You can only access your own loans');
      }

      return loan;
    }

    await this.assertLibraryAccess(
      tx,
      actor,
      loan.schoolId,
      loan.bookCopy.libraryId,
    );

    return loan;
  }

  async issue(actor: LoanActor, dto: IssueLoanDto) {
    this.assertCanManage(actor);

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const borrowRequest = await tx.borrowRequest.findUnique({
            where: { id: dto.borrowRequestId },
            include: {
              borrower: true,
              loan: true,
            },
          });

          if (!borrowRequest) {
            throw new NotFoundException('Borrow request not found');
          }

          const schoolId = borrowRequest.schoolId;

          if (
            actor.role !== UserRole.PLATFORM_SUPER_ADMIN &&
            actor.schoolId !== schoolId
          ) {
            throw new ForbiddenException(
              'You cannot issue a loan for another school',
            );
          }

          await this.ensureActiveSchool(tx, schoolId);
          await this.assertLibraryAccess(
            tx,
            actor,
            schoolId,
            borrowRequest.libraryId,
          );

          if (borrowRequest.status !== BorrowRequestStatus.APPROVED) {
            throw new BadRequestException(
              'Only approved borrow requests can be issued',
            );
          }

          if (borrowRequest.loan) {
            throw new ConflictException(
              'A loan has already been issued for this borrow request',
            );
          }

          if (
            !borrowRequest.borrower.isActive ||
            (borrowRequest.borrower.role !== UserRole.STUDENT &&
              borrowRequest.borrower.role !== UserRole.TEACHER)
          ) {
            throw new ForbiddenException(
              'The borrower is not eligible to borrow books',
            );
          }

          const bookCopy = await tx.bookCopy.findFirst({
            where: {
              id: dto.bookCopyId,
              schoolId,
              bookId: borrowRequest.bookId,
              libraryId: borrowRequest.libraryId,
            },
            include: {
              book: true,
              library: true,
            },
          });

          if (!bookCopy) {
            throw new NotFoundException(
              'The selected book copy does not belong to the approved request',
            );
          }

          if (bookCopy.status !== BookCopyStatus.AVAILABLE) {
            throw new ConflictException(
              'This book copy is not available for issuing',
            );
          }

          const policy = await tx.schoolLibraryPolicy.findUnique({
            where: { schoolId },
          });

          if (!policy) {
            throw new NotFoundException(
              'The school library policy has not been configured',
            );
          }

          const now = new Date();

          const activeLoanCount = await tx.loan.count({
            where: {
              schoolId,
              borrowerId: borrowRequest.borrowerId,
              status: {
                in: [LoanStatus.ACTIVE, LoanStatus.OVERDUE],
              },
            },
          });

          if (activeLoanCount >= policy.maxActiveLoans) {
            throw new ConflictException(
              `The borrower has reached the maximum of ${policy.maxActiveLoans} active loans`,
            );
          }

          if (policy.blockBorrowingWhenOverdue) {
            const overdueLoan = await tx.loan.findFirst({
              where: {
                schoolId,
                borrowerId: borrowRequest.borrowerId,
                OR: [
                  { status: LoanStatus.OVERDUE },
                  {
                    status: LoanStatus.ACTIVE,
                    dueAt: { lte: now },
                  },
                ],
              },
              select: { id: true },
            });

            if (overdueLoan) {
              throw new ConflictException(
                'The borrower has an overdue book and cannot borrow another book',
              );
            }
          }

          const copyUpdate = await tx.bookCopy.updateMany({
            where: {
              id: bookCopy.id,
              schoolId,
              status: BookCopyStatus.AVAILABLE,
            },
            data: {
              status: BookCopyStatus.BORROWED,
            },
          });

          if (copyUpdate.count !== 1) {
            throw new ConflictException(
              'This book copy is no longer available',
            );
          }

          const issuedAt = now;
          const dueAt = new Date(issuedAt);
          dueAt.setDate(dueAt.getDate() + policy.loanPeriodDays);

          const loan = await tx.loan.create({
            data: {
              schoolId,
              borrowerId: borrowRequest.borrowerId,
              bookCopyId: bookCopy.id,
              borrowRequestId: borrowRequest.id,
              issuedById: actor.id,
              issuedAt,
              dueAt,
              status: LoanStatus.ACTIVE,
            },
            include: {
              borrower: {
                select: {
                  id: true,
                  name: true,
                  email: true,
                  role: true,
                },
              },
              issuedBy: {
                select: {
                  id: true,
                  name: true,
                  email: true,
                },
              },
              bookCopy: {
                include: {
                  book: true,
                  library: true,
                },
              },
              borrowRequest: true,
            },
          });

          return loan;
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
          'The loan could not be issued because the record changed. Please try again',
        );
      }

      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'A loan has already been issued for this borrow request',
        );
      }

      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2003'
      ) {
        throw new BadRequestException('The loan references an invalid record');
      }

      throw error;
    }
  }

  async findMine(actor: LoanActor) {
    if (actor.role !== UserRole.STUDENT && actor.role !== UserRole.TEACHER) {
      throw new ForbiddenException(
        'Only students and teachers can view their own loans',
      );
    }

    if (!actor.schoolId) {
      throw new ForbiddenException('Your account is not assigned to a school');
    }

    return this.prisma.loan.findMany({
      where: {
        borrowerId: actor.id,
        schoolId: actor.schoolId,
      },
      include: {
        issuedBy: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        bookCopy: {
          include: {
            book: true,
            library: true,
          },
        },
      },
      orderBy: {
        issuedAt: 'desc',
      },
    });
  }

  async findAll(actor: LoanActor, requestedSchoolId?: string) {
    this.assertCanManage(actor);

    const schoolId = this.getSchoolScope(actor, requestedSchoolId);

    const where: Prisma.LoanWhereInput = {
      ...(schoolId ? { schoolId } : {}),
    };

    if (actor.role === UserRole.LIBRARIAN) {
      const assignments = await this.prisma.libraryAssignment.findMany({
        where: {
          userId: actor.id,
          schoolId: actor.schoolId!,
        },
        select: { libraryId: true },
      });

      where.bookCopy = {
        libraryId: {
          in: assignments.map((assignment) => assignment.libraryId),
        },
      };
    }

    return this.prisma.loan.findMany({
      where,
      include: {
        borrower: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
          },
        },
        issuedBy: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        bookCopy: {
          include: {
            book: true,
            library: true,
          },
        },
      },
      orderBy: {
        issuedAt: 'desc',
      },
    });
  }

  async findOne(actor: LoanActor, loanId: string) {
    if (
      actor.role !== UserRole.PLATFORM_SUPER_ADMIN &&
      actor.role !== UserRole.SCHOOL_ADMIN &&
      actor.role !== UserRole.LIBRARIAN &&
      actor.role !== UserRole.STUDENT &&
      actor.role !== UserRole.TEACHER
    ) {
      throw new ForbiddenException('You cannot view this loan');
    }

    return this.prisma.$transaction((tx) =>
      this.getAccessibleLoan(tx, actor, loanId),
    );
  }

  async returnLoan(actor: LoanActor, loanId: string) {
    this.assertCanManage(actor);

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const loan = await this.getAccessibleLoan(tx, actor, loanId);

          if (
            loan.status !== LoanStatus.ACTIVE &&
            loan.status !== LoanStatus.OVERDUE
          ) {
            throw new ConflictException(
              'This loan has already been returned or closed',
            );
          }

          const now = new Date();

          const copyUpdate = await tx.bookCopy.updateMany({
            where: {
              id: loan.bookCopyId,
              schoolId: loan.schoolId,
              status: BookCopyStatus.BORROWED,
            },
            data: {
              status: BookCopyStatus.AVAILABLE,
            },
          });

          if (copyUpdate.count !== 1) {
            throw new ConflictException(
              'The book copy is not currently marked as borrowed',
            );
          }

          const loanUpdate = await tx.loan.updateMany({
            where: {
              id: loan.id,
              schoolId: loan.schoolId,
              status: {
                in: [LoanStatus.ACTIVE, LoanStatus.OVERDUE],
              },
            },
            data: {
              status: LoanStatus.RETURNED,
              returnedAt: now,
            },
          });

          if (loanUpdate.count !== 1) {
            throw new ConflictException(
              'This loan has already been returned or changed',
            );
          }

          return tx.loan.findFirstOrThrow({
            where: {
              id: loan.id,
              schoolId: loan.schoolId,
            },
            include: {
              borrower: {
                select: {
                  id: true,
                  name: true,
                  email: true,
                  role: true,
                },
              },
              issuedBy: {
                select: {
                  id: true,
                  name: true,
                  email: true,
                },
              },
              bookCopy: {
                include: {
                  book: true,
                  library: true,
                },
              },
              borrowRequest: true,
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
          'The return could not be completed because the record changed. Please try again',
        );
      }

      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2003'
      ) {
        throw new BadRequestException(
          'The return references an invalid record',
        );
      }

      throw error;
    }
  }
}
