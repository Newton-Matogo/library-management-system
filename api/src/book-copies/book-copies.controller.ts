import {
  Body,
  Controller,
  Delete,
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
import { BookCopiesService } from './book-copies.service';
import type { BookActor } from './book-copies.service';
import { CreateBookCopyDto } from './dto/create-book-copy.dto';
import { UpdateBookCopyDto } from './dto/update-book-copy.dto';
import { QueryBookCopiesDto } from './dto/query-book-copies.dto';

@Controller('book-copies')
@UseGuards(JwtAuthGuard, RolesGuard)
export class BookCopiesController {
  constructor(private readonly bookCopiesService: BookCopiesService) {}

  @Post()
  @Roles(
    UserRole.PLATFORM_SUPER_ADMIN,
    UserRole.SCHOOL_ADMIN,
    UserRole.LIBRARIAN,
  )
  create(@Body() dto: CreateBookCopyDto, @CurrentUser() actor: BookActor) {
    return this.bookCopiesService.create(dto, actor);
  }

  @Get()
  @Roles(
    UserRole.PLATFORM_SUPER_ADMIN,
    UserRole.SCHOOL_ADMIN,
    UserRole.LIBRARIAN,
  )
  findAll(@Query() dto: QueryBookCopiesDto, @CurrentUser() actor: BookActor) {
    return this.bookCopiesService.findAll(dto, actor);
  }

  @Get(':id')
  @Roles(
    UserRole.PLATFORM_SUPER_ADMIN,
    UserRole.SCHOOL_ADMIN,
    UserRole.LIBRARIAN,
  )
  findOne(
    @Param('id', ParseUUIDPipe) copyId: string,
    @CurrentUser() actor: BookActor,
  ) {
    return this.bookCopiesService.findOne(copyId, actor);
  }

  @Patch(':id')
  @Roles(
    UserRole.PLATFORM_SUPER_ADMIN,
    UserRole.SCHOOL_ADMIN,
    UserRole.LIBRARIAN,
  )
  update(
    @Param('id', ParseUUIDPipe) copyId: string,
    @Body() dto: UpdateBookCopyDto,
    @CurrentUser() actor: BookActor,
  ) {
    return this.bookCopiesService.update(copyId, dto, actor);
  }

  @Delete(':id')
  @Roles(
    UserRole.PLATFORM_SUPER_ADMIN,
    UserRole.SCHOOL_ADMIN,
    UserRole.LIBRARIAN,
  )
  remove(
    @Param('id', ParseUUIDPipe) copyId: string,
    @CurrentUser() actor: BookActor,
  ) {
    return this.bookCopiesService.remove(copyId, actor);
  }
}
