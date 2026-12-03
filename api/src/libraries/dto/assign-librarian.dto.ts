import { IsUUID } from 'class-validator';

export class AssignLibrarianDto {
  @IsUUID()
  userId: string;
}