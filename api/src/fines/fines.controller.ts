import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '../../generated/prisma/client';
import { CurrentUser } from '../auth/decorators/current-user/current-user.decorator';
import { Roles } from '../auth/decorators/roles/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles/roles.guard';
import { RecordFinePaymentDto } from './dto/record-fine-payment.dto';
import { WaiveFineDto } from './dto/waive-fine.dto';
import type { FineActor } from './fines.service';
import { FinesService } from './fines.service';

@Controller('fines')
@UseGuards(JwtAuthGuard, RolesGuard)
export class FinesController {
  constructor(private readonly finesService: FinesService) {}

  @Post('overdue/assess')
  @Roles(UserRole.PLATFORM_SUPER_ADMIN, UserRole.SCHOOL_ADMIN)
  assessOverdue(
    @CurrentUser() actor: FineActor,
    @Query('schoolId', new ParseUUIDPipe({ optional: true }))
    schoolId?: string,
  ) {
    return this.finesService.assessOverdue(actor, schoolId);
  }

  @Get('mine')
  @Roles(UserRole.STUDENT, UserRole.TEACHER)
  findMine(@CurrentUser() actor: FineActor) {
    return this.finesService.findMine(actor);
  }

  @Get()
  @Roles(
    UserRole.PLATFORM_SUPER_ADMIN,
    UserRole.SCHOOL_ADMIN,
    UserRole.LIBRARIAN,
  )
  findAll(
    @CurrentUser() actor: FineActor,
    @Query('schoolId', new ParseUUIDPipe({ optional: true }))
    schoolId?: string,
  ) {
    return this.finesService.findAll(actor, schoolId);
  }

  @Get(':id')
  @Roles(
    UserRole.PLATFORM_SUPER_ADMIN,
    UserRole.SCHOOL_ADMIN,
    UserRole.LIBRARIAN,
    UserRole.STUDENT,
    UserRole.TEACHER,
  )
  findOne(
    @CurrentUser() actor: FineActor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.finesService.findOne(actor, id);
  }

  @Post(':id/payments')
  @Roles(
    UserRole.PLATFORM_SUPER_ADMIN,
    UserRole.SCHOOL_ADMIN,
    UserRole.LIBRARIAN,
  )
  recordPayment(
    @CurrentUser() actor: FineActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RecordFinePaymentDto,
  ) {
    return this.finesService.recordPayment(actor, id, dto);
  }

  @Patch(':id/waive')
  @Roles(UserRole.PLATFORM_SUPER_ADMIN, UserRole.SCHOOL_ADMIN)
  waive(
    @CurrentUser() actor: FineActor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: WaiveFineDto,
  ) {
    return this.finesService.waive(actor, id, dto);
  }
}
