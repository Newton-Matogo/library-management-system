import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { BookCopyStatus } from '../../../generated/prisma/client';

export class UpdateBookCopyDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  barcode?: string;

  @IsOptional()
  @IsEnum(BookCopyStatus)
  status?: BookCopyStatus;
}
