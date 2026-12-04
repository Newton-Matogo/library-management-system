import { IsBoolean, IsOptional, IsUUID } from 'class-validator';

export class ReplaceLibrarianDto {
  @IsUUID()
  outgoingLibrarianId: string;

  @IsUUID()
  replacementLibrarianId: string;

  @IsOptional()
  @IsBoolean()
  deactivateOutgoing?: boolean;
}
