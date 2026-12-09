import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import {
  BookCopyStatus,
  BorrowRequestStatus,
  LoanStatus,
  SchoolStatus,
  UserRole,
} from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { IssueLoanDto } from './dto/issue-loan.dto';
import { LoansService } from './loans.service';

describe('LoansService', () => {
  let service: LoansService;
  let prisma: any;
  let tx: any;

  const schoolId = 'school-uuid';
  const borrowerId = 'borrower-uuid';
  const requestId = 'request-uuid';
  const copyId = 'copy-uuid';
  const loanId = 'loan-uuid';
  const libraryId = 'library-uuid';

  const admin = {
    id: 'admin-uuid',
    role: UserRole.SCHOOL_ADMIN,
    schoolId,
  };

  const student = {
    id: borrowerId,
    role: UserRole.STUDENT,
    schoolId,
  };

  const issueDto: IssueLoanDto = {
    borrowRequestId: requestId,
    bookCopyId: copyId,
  };

  const approvedRequest = {
    id: requestId,
    schoolId,
    borrowerId,
    bookId: 'book-uuid',
    libraryId,
    status: BorrowRequestStatus.APPROVED,
    borrower: {
      id: borrowerId,
      isActive: true,
      role: UserRole.STUDENT,
    },
    loan: null,
  };

  const availableCopy = {
    id: copyId,
    schoolId,
    bookId: 'book-uuid',
    libraryId,
    status: BookCopyStatus.AVAILABLE,
    book: {},
    library: {},
  };

  const policy = {
    schoolId,
    maxActiveLoans: 3,
    loanPeriodDays: 14,
    finePerDay: 10,
    gracePeriodDays: 0,
    blockBorrowingWhenOverdue: true,
  };

  beforeEach(() => {
    tx = {
      school: {
        findUnique: jest.fn().mockResolvedValue({
          id: schoolId,
          status: SchoolStatus.ACTIVE,
        }),
      },
      borrowRequest: {
        findUnique: jest.fn().mockResolvedValue(approvedRequest),
      },
      bookCopy: {
        findFirst: jest.fn().mockResolvedValue(availableCopy),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      schoolLibraryPolicy: {
        findUnique: jest.fn().mockResolvedValue(policy),
      },
      loan: {
        count: jest.fn().mockResolvedValue(0),
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({
          id: loanId,
          schoolId,
          borrowerId,
          bookCopyId: copyId,
          status: LoanStatus.ACTIVE,
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findFirstOrThrow: jest.fn().mockResolvedValue({
          id: loanId,
          status: LoanStatus.RETURNED,
        }),
      },
      libraryAssignment: {
        findFirst: jest.fn().mockResolvedValue({ libraryId }),
      },
    };

    prisma = {
      $transaction: jest.fn(async (callback: any) => callback(tx)),
      loan: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      libraryAssignment: {
        findMany: jest.fn().mockResolvedValue([{ libraryId }]),
      },
    };

    service = new LoansService(prisma as PrismaService);
  });

  describe('issue', () => {
    it('should issue a loan for an approved request', async () => {
      const result = await service.issue(admin, issueDto);

      expect(result.id).toBe(loanId);

      expect(tx.bookCopy.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: copyId,
            status: BookCopyStatus.AVAILABLE,
          }),
          data: {
            status: BookCopyStatus.BORROWED,
          },
        }),
      );

      expect(tx.loan.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            borrowerId,
            bookCopyId: copyId,
            borrowRequestId: requestId,
            issuedById: admin.id,
            status: LoanStatus.ACTIVE,
          }),
        }),
      );
    });

    it('should reject a request that has not been approved', async () => {
      tx.borrowRequest.findUnique.mockResolvedValue({
        ...approvedRequest,
        status: BorrowRequestStatus.PENDING,
      });

      await expect(service.issue(admin, issueDto)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should reject an unavailable book copy', async () => {
      tx.bookCopy.findFirst.mockResolvedValue({
        ...availableCopy,
        status: BookCopyStatus.BORROWED,
      });

      await expect(service.issue(admin, issueDto)).rejects.toThrow(
        ConflictException,
      );
    });

    it('should reject a borrower who has reached the loan limit', async () => {
      tx.loan.count.mockResolvedValue(3);

      await expect(service.issue(admin, issueDto)).rejects.toThrow(
        ConflictException,
      );
    });

    it('should reject borrowing when the borrower has an overdue loan', async () => {
      tx.loan.findFirst.mockResolvedValue({
        id: 'overdue-loan-uuid',
      });

      await expect(service.issue(admin, issueDto)).rejects.toThrow(
        ConflictException,
      );
    });

    it('should reject a borrower who is inactive', async () => {
      tx.borrowRequest.findUnique.mockResolvedValue({
        ...approvedRequest,
        borrower: {
          ...approvedRequest.borrower,
          isActive: false,
        },
      });

      await expect(service.issue(admin, issueDto)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should reject issuing a loan without a school policy', async () => {
      tx.schoolLibraryPolicy.findUnique.mockResolvedValue(null);

      await expect(service.issue(admin, issueDto)).rejects.toThrow();
    });

    it('should reject issuing a loan for an inactive school', async () => {
      tx.school.findUnique.mockResolvedValue({
        id: schoolId,
        status: SchoolStatus.SUSPENDED,
      });

      await expect(service.issue(admin, issueDto)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('findMine', () => {
    it('should reject users who are not students or teachers', async () => {
      await expect(service.findMine(admin)).rejects.toThrow(ForbiddenException);
    });

    it('should return the current student loans', async () => {
      prisma.loan.findMany.mockResolvedValue([{ id: loanId, borrowerId }]);

      const result = await service.findMine(student);

      expect(result).toHaveLength(1);

      expect(prisma.loan.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            borrowerId,
            schoolId,
          },
        }),
      );
    });
  });

  describe('returnLoan', () => {
    it('should return an active loan and make the copy available', async () => {
      tx.loan.findFirst.mockResolvedValue({
        id: loanId,
        schoolId,
        borrowerId,
        bookCopyId: copyId,
        status: LoanStatus.ACTIVE,
        bookCopy: {
          libraryId,
        },
      });

      const result = await service.returnLoan(admin, loanId);

      expect(result.status).toBe(LoanStatus.RETURNED);

      expect(tx.bookCopy.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: copyId,
            status: BookCopyStatus.BORROWED,
          }),
          data: {
            status: BookCopyStatus.AVAILABLE,
          },
        }),
      );

      expect(tx.loan.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: loanId,
          }),
          data: expect.objectContaining({
            status: LoanStatus.RETURNED,
            returnedAt: expect.any(Date),
          }),
        }),
      );
    });

    it('should reject returning a loan that is already closed', async () => {
      tx.loan.findFirst.mockResolvedValue({
        id: loanId,
        schoolId,
        borrowerId,
        bookCopyId: copyId,
        status: LoanStatus.RETURNED,
        bookCopy: {
          libraryId,
        },
      });

      await expect(service.returnLoan(admin, loanId)).rejects.toThrow(
        ConflictException,
      );
    });

    it('should reject students from returning loans through the staff endpoint', async () => {
      await expect(service.returnLoan(student, loanId)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('findOne', () => {
    it('should reject a borrower accessing another borrower loan', async () => {
      tx.loan.findFirst.mockResolvedValue({
        id: loanId,
        schoolId,
        borrowerId: 'another-borrower-uuid',
        bookCopy: {
          libraryId,
        },
      });

      await expect(service.findOne(student, loanId)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });
});
