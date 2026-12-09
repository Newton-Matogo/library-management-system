import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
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
import { FineActor, FinesService } from './fines.service';

describe('FinesService', () => {
  let service: FinesService;
  let prisma: any;
  let tx: any;

  const schoolId = 'school-uuid';
  const borrowerId = 'borrower-uuid';
  const fineId = 'fine-uuid';
  const loanId = 'loan-uuid';
  const libraryId = 'library-uuid';

  const admin: FineActor = {
    id: 'admin-uuid',
    role: UserRole.SCHOOL_ADMIN,
    schoolId,
  };

  const student: FineActor = {
    id: borrowerId,
    role: UserRole.STUDENT,
    schoolId,
  };

  const fine = {
    id: fineId,
    schoolId,
    loanId,
    type: FineType.OVERDUE,
    amount: new Prisma.Decimal(100),
    amountPaid: new Prisma.Decimal(0),
    waivedAmount: new Prisma.Decimal(0),
    status: FineStatus.UNPAID,
    assessedAt: new Date('2026-12-01T10:00:00.000Z'),
    loan: {
      id: loanId,
      schoolId,
      borrowerId,
      borrower: {
        id: borrowerId,
        name: 'Test Borrower',
        email: 'borrower@example.com',
        role: UserRole.STUDENT,
      },
      bookCopy: {
        libraryId,
        book: { title: 'Test Book' },
        library: { id: libraryId },
      },
    },
    waivedBy: null,
    payments: [],
  };

  const paymentDto: RecordFinePaymentDto = {
    amount: 40,
    reference: 'PAY-001',
    notes: 'Test payment',
  };

  const waiverDto: WaiveFineDto = {
    reason: 'Approved by school administration',
  };

  beforeEach(() => {
    tx = {
      school: {
        findUnique: jest.fn().mockResolvedValue({
          id: schoolId,
          status: SchoolStatus.ACTIVE,
        }),
      },
      schoolLibraryPolicy: {
        findUnique: jest.fn().mockResolvedValue({
          schoolId,
          finePerDay: new Prisma.Decimal(10),
          gracePeriodDays: 0,
        }),
      },
      loan: {
        findMany: jest.fn().mockResolvedValue([]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      fine: {
        findFirst: jest.fn().mockResolvedValue(fine),
        findMany: jest.fn().mockResolvedValue([fine]),
        create: jest.fn().mockResolvedValue({ id: fineId }),
        update: jest.fn().mockResolvedValue(fine),
        findUniqueOrThrow: jest.fn().mockResolvedValue(fine),
      },
      finePayment: {
        create: jest.fn().mockResolvedValue({ id: 'payment-uuid' }),
      },
      libraryAssignment: {
        findFirst: jest.fn().mockResolvedValue({ libraryId }),
      },
    };

    prisma = {
      $transaction: jest.fn(async (callback: any) => callback(tx)),
      fine: {
        findMany: jest.fn().mockResolvedValue([fine]),
      },
      libraryAssignment: {
        findMany: jest.fn().mockResolvedValue([{ libraryId }]),
      },
    };

    service = new FinesService(prisma as PrismaService);
  });

  describe('findMine', () => {
    it('should return the current student fines', async () => {
      const result = await service.findMine(student);

      expect(result).toHaveLength(1);

      expect(prisma.fine.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            schoolId,
            loan: { borrowerId },
          },
        }),
      );
    });

    it('should reject staff trying to use the borrower endpoint', async () => {
      await expect(service.findMine(admin)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('findAll', () => {
    it('should restrict a school administrator to their own school', async () => {
      await service.findAll(admin);

      expect(prisma.fine.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { schoolId },
        }),
      );
    });

    it('should reject a school administrator requesting another school', async () => {
      await expect(
        service.findAll(admin, 'another-school-uuid'),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('findOne', () => {
    it('should allow a borrower to view their own fine', async () => {
      const result = await service.findOne(student, fineId);

      expect(result.id).toBe(fineId);
    });

    it('should reject a borrower accessing another borrower fine', async () => {
      tx.fine.findFirst.mockResolvedValue({
        ...fine,
        loan: {
          ...fine.loan,
          borrowerId: 'another-borrower-uuid',
        },
      });

      await expect(service.findOne(student, fineId)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should reject a fine outside the administrator school', async () => {
      tx.fine.findFirst.mockResolvedValue(null);

      await expect(service.findOne(admin, fineId)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('recordPayment', () => {
    it('should record a partial payment and update the fine balance', async () => {
      await service.recordPayment(admin, fineId, paymentDto);

      expect(tx.finePayment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            schoolId,
            fineId,
            receivedById: admin.id,
            amount: new Prisma.Decimal(40),
            reference: paymentDto.reference,
          }),
        }),
      );

      expect(tx.fine.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: fineId },
          data: expect.objectContaining({
            amountPaid: new Prisma.Decimal(40),
            status: FineStatus.PARTIALLY_PAID,
          }),
        }),
      );
    });

    it('should reject a payment greater than the outstanding balance', async () => {
      await expect(
        service.recordPayment(admin, fineId, {
          amount: 150,
        }),
      ).rejects.toThrow(BadRequestException);

      expect(tx.finePayment.create).not.toHaveBeenCalled();
    });

    it('should reject payments against an already paid fine', async () => {
      tx.fine.findFirst.mockResolvedValue({
        ...fine,
        status: FineStatus.PAID,
      });

      await expect(
        service.recordPayment(admin, fineId, paymentDto),
      ).rejects.toThrow(ConflictException);
    });

    it('should reject borrowers attempting to record payments', async () => {
      await expect(
        service.recordPayment(student, fineId, paymentDto),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('waive', () => {
    it('should waive the outstanding fine balance and record the reason', async () => {
      await service.waive(admin, fineId, waiverDto);

      expect(tx.fine.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: fineId },
          data: expect.objectContaining({
            waivedById: admin.id,
            waivedAt: expect.any(Date),
            waiverReason: waiverDto.reason,
            status: FineStatus.WAIVED,
          }),
        }),
      );
    });

    it('should reject a borrower attempting to waive a fine', async () => {
      await expect(
        service.waive(student, fineId, waiverDto),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should reject a waiver without a reason', async () => {
      await expect(
        service.waive(admin, fineId, { reason: '   ' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject waiving an already paid fine', async () => {
      tx.fine.findFirst.mockResolvedValue({
        ...fine,
        status: FineStatus.PAID,
      });

      await expect(
        service.waive(admin, fineId, waiverDto),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('assessOverdue', () => {
    it('should reject a librarian attempting to run school-wide assessments', async () => {
      const librarian: FineActor = {
        id: 'librarian-uuid',
        role: UserRole.LIBRARIAN,
        schoolId,
      };

      await expect(
        service.assessOverdue(librarian),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should reject assessment when the school has no policy', async () => {
      tx.schoolLibraryPolicy.findUnique.mockResolvedValue(null);

      await expect(
        service.assessOverdue(admin),
      ).rejects.toThrow(NotFoundException);
    });

    it('should update overdue loan statuses even when no fines are eligible yet', async () => {
      await service.assessOverdue(admin);

      expect(tx.loan.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            schoolId,
            status: LoanStatus.ACTIVE,
            dueAt: expect.objectContaining({
              lt: expect.any(Date),
            }),
          }),
          data: { status: LoanStatus.OVERDUE },
        }),
      );
    });

    it('should reject assessment for an inactive school', async () => {
      tx.school.findUnique.mockResolvedValue({
        id: schoolId,
        status: SchoolStatus.SUSPENDED,
      });

      await expect(
        service.assessOverdue(admin),
      ).rejects.toThrow(ForbiddenException);
    });
  });
});
