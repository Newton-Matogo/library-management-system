import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDefined,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  DamagedBookPolicy,
  LostBookPolicy,
} from '../../../generated/prisma/client';

export class CreateSchoolLibraryPolicyDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  maxActiveLoans?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  loanPeriodDays?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  finePerDay?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(365)
  gracePeriodDays?: number;

  @IsOptional()
  @IsBoolean()
  blockBorrowingWhenOverdue?: boolean;

  @IsOptional()
  @IsEnum(LostBookPolicy)
  lostBookPolicy?: LostBookPolicy;

  @IsOptional()
  @IsEnum(DamagedBookPolicy)
  damagedBookPolicy?: DamagedBookPolicy;

  @IsDefined()
  @ValidateIf((dto) => dto.lostBookPolicy === LostBookPolicy.FIXED_FINE)
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  lostBookFixedFine?: number;

  @IsDefined()
  @ValidateIf((dto) => dto.damagedBookPolicy === DamagedBookPolicy.FIXED_FINE)
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  damagedBookFixedFine?: number;
}
