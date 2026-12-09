import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class CreateLostBookReportDto {
  @IsUUID()
  bookCopyId: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}
