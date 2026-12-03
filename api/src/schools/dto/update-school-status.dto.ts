import { IsEnum } from 'class-validator';
import { SchoolStatus } from '../../../generated/prisma/client';

export class UpdateSchoolStatusDto {
  @IsEnum(SchoolStatus)
  status: SchoolStatus;
}
