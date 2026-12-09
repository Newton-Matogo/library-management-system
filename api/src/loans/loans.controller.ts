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
import { IssueLoanDto } from './dto/issue-loan.dto';
import type { LoanActor } from './loans.service';
import { LoansService } from './loans.service';

@Controller('loans')
@UseGuards(JwtAuthGuard, RolesGuard)
export class LoansController {
  constructor(private readonly loansService: LoansService) {}

  @Post('issue')
  @Roles(
    UserRole.PLATFORM_SUPER_ADMIN,
    UserRole.SCHOOL_ADMIN,
    UserRole.LIBRARIAN,
  )
  issue(@CurrentUser() actor: LoanActor, @Body() dto: IssueLoanDto) {
    return this.loansService.issue(actor, dto);
  }

  @Get('mine')
  @Roles(UserRole.STUDENT, UserRole.TEACHER)
  findMine(@CurrentUser() actor: LoanActor) {
    return this.loansService.findMine(actor);
  }

  @Get()
  @Roles(
    UserRole.PLATFORM_SUPER_ADMIN,
    UserRole.SCHOOL_ADMIN,
    UserRole.LIBRARIAN,
  )
  findAll(
    @CurrentUser() actor: LoanActor,
    @Query('schoolId', new ParseUUIDPipe({ optional: true }))
    schoolId?: string,
  ) {
    return this.loansService.findAll(actor, schoolId);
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
    @CurrentUser() actor: LoanActor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.loansService.findOne(actor, id);
  }

  @Patch(':id/return')
  @Roles(
    UserRole.PLATFORM_SUPER_ADMIN,
    UserRole.SCHOOL_ADMIN,
    UserRole.LIBRARIAN,
  )
  returnLoan(
    @CurrentUser() actor: LoanActor,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.loansService.returnLoan(actor, id);
  }
}
