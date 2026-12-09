import { IsUUID } from 'class-validator';

export class CreateBorrowRequestDto {
  @IsUUID()
  bookId: string;

  @IsUUID()
  libraryId: string;
}
