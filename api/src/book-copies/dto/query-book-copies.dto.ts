import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';
import { BookCopyStatus } from '../../../generated/prisma/client';

export class QueryBookCopiesDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  barcode?: string;

  @IsOptional()
  @IsUUID('4')
  bookId?: string;

  @IsOptional()
  @IsUUID('4')
  libraryId?: string;

  @IsOptional()
  @IsEnum(BookCopyStatus)
  status?: BookCopyStatus;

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
