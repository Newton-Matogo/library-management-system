import { IsDateString } from 'class-validator';

export class NotifyWaitlistDto {
  @IsDateString()
  expiresAt: string;
}
