import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  FineStatus,
  FineType,
  LoanStatus,
  Prisma,
  SchoolStatus,
  UserRole,
} from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { RecordFinePaymentDto } from './dto/record-fine-payment.dto';
import { WaiveFineDto } from './dto/waive-fine.dto';

export interface FineActor {
  id: string;
  role: UserRole;
  schoolId: string | null;
}

@Injectable()
export class FinesService {
  constructor(private readonly prisma: PrismaService) {}

  private assertCanManage(actor: FineActor): void {
    if (
      actor.role !== UserRole.PLATFORM_SUPER_ADMIN &&
      actor.role !== UserRole.SCHOOL_ADMIN &&
      actor.role !== UserRole.LIBRARIAN
    ) {
      throw new ForbiddenException('You cannot manage fines');
    }
  }

  private assertCanWaive(actor: FineActor): void {
    if (
      actor.role !== UserRole.PLATFORM_SUPER_ADMIN &&
      actor.role !== UserRole.SCHOOL_ADMIN
    ) {
      throw new ForbiddenException(
        'Only school administrators can waive fines',
      );
    }
  }

  private getSchoolScope(
    actor: FineActor,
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
    actor: FineActor,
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

  private async getAccessibleFine(
    tx: Prisma.TransactionClient,
    actor: FineActor,
    fineId: string,
  ) {
    const schoolId = this.getSchoolScope(actor);

    const fine = await tx.fine.findFirst({
      where: {
        id: fineId,
        ...(schoolId ? { schoolId } : {}),
      },
      include: {
        loan: {
          include: {
            borrower: {
              select: {
                id: true,
                name: true,
                email: true,
                role: true,
              },
            },
            bookCopy: {
              include: {
                book: true,
                library: true,
              },
            },
          },
        },
        lostBookReport: {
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
                    role: true,
                  },
                },
              },
            },
          },
        },
        damageReport: {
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
                    role: true,
                  },
                },
              },
            },
          },
        },
        waivedBy: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        payments: {
          include: {
            receivedBy: {
              select: {
                id: true,
                name: true,
                email: true,
              },
            },
          },
          orderBy: { paidAt: 'desc' },
        },
      },
    });

    if (!fine) {
      throw new NotFoundException('Fine not found');
    }

    if (actor.role === UserRole.STUDENT || actor.role === UserRole.TEACHER) {
      const borrowerId =
        fine.loan?.borrowerId ??
        fine.lostBookReport?.loan?.borrowerId ??
        fine.damageReport?.loan?.borrowerId;

      if (!borrowerId || borrowerId !== actor.id) {
        throw new ForbiddenException('You can only access your own fines');
      }

      return fine;
    }

    this.assertCanManage(actor);

    const libraryId =
      fine.loan?.bookCopy.libraryId ??
      fine.lostBookReport?.bookCopy.libraryId ??
      fine.damageReport?.bookCopy.libraryId;

    if (!libraryId) {
      throw new NotFoundException('Fine book-copy details not found');
    }

    await this.assertLibraryAccess(tx, actor, fine.schoolId, libraryId);

    return fine;
  }

  async findMine(actor: FineActor) {
    if (actor.role !== UserRole.STUDENT && actor.role !== UserRole.TEACHER) {
      throw new ForbiddenException(
        'Only students and teachers can view their own fines',
      );
    }

    if (!actor.schoolId) {
      throw new ForbiddenException('Your account is not assigned to a school');
    }

    return this.prisma.fine.findMany({
      where: {
        schoolId: actor.schoolId,
        loan: {
          borrowerId: actor.id,
        },
      },
      include: {
        loan: {
          include: {
            bookCopy: {
              include: {
                book: true,
                library: true,
              },
            },
          },
        },
        payments: true,
      },
      orderBy: { assessedAt: 'desc' },
    });
  }

  async findAll(actor: FineActor, requestedSchoolId?: string) {
    this.assertCanManage(actor);

    const schoolId = this.getSchoolScope(actor, requestedSchoolId);

    const where: Prisma.FineWhereInput = {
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

      where.loan = {
        bookCopy: {
          libraryId: {
            in: assignments.map((assignment) => assignment.libraryId),
          },
        },
      };
    }

    return this.prisma.fine.findMany({
      where,
      include: {
        loan: {
          include: {
            borrower: {
              select: {
                id: true,
                name: true,
                email: true,
                role: true,
              },
            },
            bookCopy: {
              include: {
                book: true,
                library: true,
              },
            },
          },
        },
        payments: true,
      },
      orderBy: { assessedAt: 'desc' },
    });
  }

  async findOne(actor: FineActor, fineId: string) {
    if (
      actor.role !== UserRole.PLATFORM_SUPER_ADMIN &&
      actor.role !== UserRole.SCHOOL_ADMIN &&
      actor.role !== UserRole.LIBRARIAN &&
      actor.role !== UserRole.STUDENT &&
      actor.role !== UserRole.TEACHER
    ) {
      throw new ForbiddenException('You cannot view this fine');
    }

    return this.prisma.$transaction((tx) =>
      this.getAccessibleFine(tx, actor, fineId),
    );
  }

  async assessOverdue(actor: FineActor, requestedSchoolId?: string) {
    this.assertCanManage(actor);

    const schoolId = this.getSchoolScope(actor);

    if (!schoolId) {
      throw new BadRequestException(
        'A school ID is required to assess overdue fines',
      );
    }

    if (actor.role === UserRole.LIBRARIAN) {
      throw new ForbiddenException(
        'Only school administrators can run overdue fine assessments',
      );
    }

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          await this.ensureActiveSchool(tx, schoolId);

          const policy = await tx.schoolLibraryPolicy.findUnique({
            where: { schoolId },
          });

          if (!policy) {
            throw new NotFoundException(
              'The school library policy has not been configured',
            );
          }

          const now = new Date();

          // Loan status changes immediately after the due date.
          // The grace period affects fine assessment only.
          await tx.loan.updateMany({
            where: {
              schoolId,
              status: LoanStatus.ACTIVE,
              dueAt: { lt: now },
            },
            data: { status: LoanStatus.OVERDUE },
          });

          const eligibleLoans = await tx.loan.findMany({
            where: {
              schoolId,
              status: {
                in: [LoanStatus.ACTIVE, LoanStatus.OVERDUE],
              },
              dueAt: {
                lt: new Date(
                  now.getTime() - policy.gracePeriodDays * 24 * 60 * 60 * 1000,
                ),
              },
            },
            include: {
              borrower: {
                select: {
                  id: true,
                  name: true,
                },
              },
              bookCopy: {
                include: {
                  book: true,
                },
              },
            },
          });

          const assessed: string[] = [];
          const skipped: string[] = [];

          for (const loan of eligibleLoans) {
            const overdueStart = new Date(
              loan.dueAt.getTime() +
                policy.gracePeriodDays * 24 * 60 * 60 * 1000,
            );

            const nextAssessment = new Date(
              Math.max(overdueStart.getTime(), loan.dueAt.getTime()),
            );

            const latestFine = await tx.fine.findFirst({
              where: {
                loanId: loan.id,
                schoolId,
                type: FineType.OVERDUE,
              },
              orderBy: { assessedAt: 'desc' },
              select: { assessedAt: true },
            });

            const assessmentStart = latestFine
              ? new Date(latestFine.assessedAt)
              : nextAssessment;

            const firstChargeTime = new Date(
              assessmentStart.getTime() + 24 * 60 * 60 * 1000,
            );

            if (now.getTime() < firstChargeTime.getTime()) {
              skipped.push(loan.id);
              continue;
            }

            const daysDue = Math.floor(
              (now.getTime() - assessmentStart.getTime()) /
                (24 * 60 * 60 * 1000),
            );

            if (daysDue <= 0) {
              skipped.push(loan.id);
              continue;
            }

            for (let day = 0; day < daysDue; day++) {
              const assessedAt = new Date(
                assessmentStart.getTime() + (day + 1) * 24 * 60 * 60 * 1000,
              );

              const existing = await tx.fine.findFirst({
                where: {
                  loanId: loan.id,
                  schoolId,
                  type: FineType.OVERDUE,
                  assessedAt: {
                    gte: new Date(
                      Date.UTC(
                        assessedAt.getUTCFullYear(),
                        assessedAt.getUTCMonth(),
                        assessedAt.getUTCDate(),
                      ),
                    ),
                    lt: new Date(
                      Date.UTC(
                        assessedAt.getUTCFullYear(),
                        assessedAt.getUTCMonth(),
                        assessedAt.getUTCDate() + 1,
                      ),
                    ),
                  },
                },
                select: { id: true },
              });

              if (existing) {
                continue;
              }

              await tx.fine.create({
                data: {
                  schoolId,
                  loanId: loan.id,
                  type: FineType.OVERDUE,
                  amount: policy.finePerDay,
                  description: `Overdue fine for ${loan.bookCopy.book.title}`,
                  assessedAt,
                },
              });

              assessed.push(loan.id);
            }
          }

          return {
            schoolId,
            assessedLoanIds: [...new Set(assessed)],
            skippedLoanIds: [...new Set(skipped)],
            assessedFineCount: assessed.length,
          };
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
          'Overdue assessment encountered a concurrent change. Please try again',
        );
      }

      throw error;
    }
  }

  async recordPayment(
    actor: FineActor,
    fineId: string,
    dto: RecordFinePaymentDto,
  ) {
    this.assertCanManage(actor);

    if (
      actor.role !== UserRole.PLATFORM_SUPER_ADMIN &&
      actor.role !== UserRole.SCHOOL_ADMIN &&
      actor.role !== UserRole.LIBRARIAN
    ) {
      throw new ForbiddenException('You cannot record fine payments');
    }

    if (!Number.isFinite(dto.amount) || dto.amount <= 0) {
      throw new BadRequestException('Payment amount must be greater than zero');
    }

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const fine = await this.getAccessibleFine(tx, actor, fineId);

          if (
            fine.status === FineStatus.PAID ||
            fine.status === FineStatus.WAIVED
          ) {
            throw new ConflictException(
              'This fine is already settled and cannot receive payments',
            );
          }

          const amount = new Prisma.Decimal(dto.amount);
          const outstanding = fine.amount
            .minus(fine.amountPaid)
            .minus(fine.waivedAmount);

          if (amount.greaterThan(outstanding)) {
            throw new BadRequestException(
              'Payment cannot exceed the outstanding fine balance',
            );
          }

          await tx.finePayment.create({
            data: {
              schoolId: fine.schoolId,
              fineId: fine.id,
              receivedById: actor.id,
              amount,
              reference: dto.reference,
              notes: dto.notes,
            },
          });

          const newAmountPaid = fine.amountPaid.plus(amount);
          const newOutstanding = fine.amount
            .minus(newAmountPaid)
            .minus(fine.waivedAmount);

          const newStatus = newOutstanding.lessThanOrEqualTo(0)
            ? FineStatus.PAID
            : FineStatus.PARTIALLY_PAID;

          await tx.fine.update({
            where: { id: fine.id },
            data: {
              amountPaid: newAmountPaid,
              status: newStatus,
              ...(newStatus === FineStatus.PAID ? { paidAt: new Date() } : {}),
            },
          });

          return tx.fine.findUniqueOrThrow({
            where: { id: fine.id },
            include: {
              payments: true,
              loan: {
                include: {
                  borrower: {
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
              },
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
          'The payment could not be recorded because the fine changed. Please try again',
        );
      }

      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2003'
      ) {
        throw new BadRequestException(
          'The payment references an invalid staff account',
        );
      }

      throw error;
    }
  }

  async waive(actor: FineActor, fineId: string, dto: WaiveFineDto) {
    this.assertCanWaive(actor);

    const reason = dto.reason.trim();

    if (!reason) {
      throw new BadRequestException('A waiver reason is required');
    }

    return this.prisma.$transaction(
      async (tx) => {
        const fine = await this.getAccessibleFine(tx, actor, fineId);

        if (
          fine.status === FineStatus.PAID ||
          fine.status === FineStatus.WAIVED
        ) {
          throw new ConflictException(
            'This fine is already settled and cannot be waived',
          );
        }

        const outstanding = fine.amount.minus(fine.amountPaid);

        if (outstanding.lessThanOrEqualTo(0)) {
          throw new ConflictException('This fine has no outstanding balance');
        }

        return tx.fine.update({
          where: { id: fine.id },
          data: {
            waivedAmount: fine.waivedAmount.plus(outstanding),
            waivedById: actor.id,
            waivedAt: new Date(),
            waiverReason: reason,
            status: FineStatus.WAIVED,
          },
          include: {
            payments: true,
            loan: {
              include: {
                borrower: {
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
            },
          },
        });
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      },
    );
  }
}
