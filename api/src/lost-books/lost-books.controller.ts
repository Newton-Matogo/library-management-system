import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '../../generated/prisma/client';
import { CurrentUser } from '../auth/decorators/current-user/current-user.decorator';
import { Roles } from '../auth/decorators/roles/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles/roles.guard';
import { LostBooksService } from './lost-books.service';
import type { LostBookActor } from './lost-books.service';
import { CreateLostBookReportDto } from './dto/create-lost-book-report.dto';
import { QueryLostBookReportsDto } from './dto/query-lost-book-reports.dto';

@Controller('lost-books')
@UseGuards(JwtAuthGuard, RolesGuard)
export class LostBooksController {
  constructor(private readonly lostBooksService: LostBooksService) {}

  @Get()
  @Roles(
    UserRole.PLATFORM_SUPER_ADMIN,
    UserRole.SCHOOL_ADMIN,
    UserRole.LIBRARIAN,
  )
  findAll(
    @Query() dto: QueryLostBookReportsDto,
    @CurrentUser() actor: LostBookActor,
  ) {
    return this.lostBooksService.findAll(dto, actor);
  }

  @Get(':id')
  @Roles(
    UserRole.PLATFORM_SUPER_ADMIN,
    UserRole.SCHOOL_ADMIN,
    UserRole.LIBRARIAN,
  )
  findOne(@Param('id') id: string, @CurrentUser() actor: LostBookActor) {
    return this.lostBooksService.findOne(id, actor);
  }

  @Post()
  @Roles(UserRole.SCHOOL_ADMIN, UserRole.LIBRARIAN)
  create(
    @Body() dto: CreateLostBookReportDto,
    @CurrentUser() actor: LostBookActor,
  ) {
    return this.lostBooksService.create(actor, dto);
  }
}
