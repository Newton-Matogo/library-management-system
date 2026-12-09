import { IsUUID } from 'class-validator';

export class IssueLoanDto {
  @IsUUID()
  borrowRequestId: string;

  @IsUUID()
  bookCopyId: string;
}
