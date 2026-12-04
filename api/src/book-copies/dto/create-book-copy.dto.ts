import {
  IsNotEmpty,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class CreateBookCopyDto {
  @IsUUID('4')
  bookId: string;

  @IsUUID('4')
  libraryId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  barcode: string;
}
