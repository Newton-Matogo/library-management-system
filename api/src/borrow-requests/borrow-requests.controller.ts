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
import { BorrowRequestsService } from './borrow-requests.service';
import type { BorrowRequestActor } from './borrow-requests.service';
import { CreateBorrowRequestDto } from './dto/create-borrow-request.dto';
import { RejectBorrowRequestDto } from './dto/reject-borrow-request.dto';
import { CurrentUser } from '../auth/decorators/current-user/current-user.decorator';
import { Roles } from '../auth/decorators/roles/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles/roles.guard';

@Controller('borrow-requests')
@UseGuards(JwtAuthGuard, RolesGuard)
export class BorrowRequestsController {
  constructor(private readonly borrowRequestsService: BorrowRequestsService) {}

  @Post()
  @Roles(UserRole.STUDENT, UserRole.TEACHER)
  create(
    @Body() dto: CreateBorrowRequestDto,
    @CurrentUser() actor: BorrowRequestActor,
  ) {
    return this.borrowRequestsService.create(dto, actor);
  }

  @Get('mine')
  @Roles(UserRole.STUDENT, UserRole.TEACHER)
  findMine(@CurrentUser() actor: BorrowRequestActor) {
    return this.borrowRequestsService.findMine(actor);
  }

  @Get()
  @Roles(
    UserRole.PLATFORM_SUPER_ADMIN,
    UserRole.SCHOOL_ADMIN,
    UserRole.LIBRARIAN,
  )
  findAll(
    @CurrentUser() actor: BorrowRequestActor,
    @Query('schoolId', new ParseUUIDPipe({ optional: true }))
    schoolId?: string,
  ) {
    return this.borrowRequestsService.findAll(actor, schoolId);
  }

  @Patch(':id/approve')
  @Roles(
    UserRole.PLATFORM_SUPER_ADMIN,
    UserRole.SCHOOL_ADMIN,
    UserRole.LIBRARIAN,
  )
  approve(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: BorrowRequestActor,
  ) {
    return this.borrowRequestsService.approve(id, actor);
  }

  @Patch(':id/reject')
  @Roles(
    UserRole.PLATFORM_SUPER_ADMIN,
    UserRole.SCHOOL_ADMIN,
    UserRole.LIBRARIAN,
  )
  reject(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RejectBorrowRequestDto,
    @CurrentUser() actor: BorrowRequestActor,
  ) {
    return this.borrowRequestsService.reject(id, dto, actor);
  }
}
