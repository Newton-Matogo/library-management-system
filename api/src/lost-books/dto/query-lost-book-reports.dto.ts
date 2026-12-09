import { IsEnum, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { LostBookReportStatus } from '../../../generated/prisma/client';

export class QueryLostBookReportsDto {
  @IsOptional()
  @IsUUID('4')
  bookCopyId?: string;

  @IsOptional()
  @IsUUID('4')
  libraryId?: string;

  @IsOptional()
  @IsUUID('4')
  loanId?: string;

  @IsOptional()
  @IsEnum(LostBookReportStatus)
  status?: LostBookReportStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 10;
}
