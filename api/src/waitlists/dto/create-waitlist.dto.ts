import { IsUUID } from 'class-validator';

export class CreateWaitlistDto {
  @IsUUID()
  bookId: string;

  @IsUUID()
  libraryId: string;
}
