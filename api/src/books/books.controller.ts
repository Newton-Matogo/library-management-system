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
import { BooksService } from './books.service';
import type { BookActor } from './books.service';
import { CreateBookDto } from './dto/create-book.dto';
import { UpdateBookDto } from './dto/update-book.dto';
import { QueryBooksDto } from './dto/query-books.dto';

@Controller('books')
@UseGuards(JwtAuthGuard, RolesGuard)
export class BooksController {
  constructor(private readonly booksService: BooksService) {}

  @Post()
  @Roles(
    UserRole.PLATFORM_SUPER_ADMIN,
    UserRole.SCHOOL_ADMIN,
    UserRole.LIBRARIAN,
  )
  create(@Body() dto: CreateBookDto, @CurrentUser() actor: BookActor) {
    return this.booksService.create(dto, actor);
  }

  @Get()
  @Roles(
    UserRole.PLATFORM_SUPER_ADMIN,
    UserRole.SCHOOL_ADMIN,
    UserRole.LIBRARIAN,
    UserRole.TEACHER,
    UserRole.STUDENT,
  )
  findAll(@Query() dto: QueryBooksDto, @CurrentUser() actor: BookActor) {
    return this.booksService.findAll(dto, actor);
  }

  @Get(':id')
  @Roles(
    UserRole.PLATFORM_SUPER_ADMIN,
    UserRole.SCHOOL_ADMIN,
    UserRole.LIBRARIAN,
    UserRole.TEACHER,
    UserRole.STUDENT,
  )
  findOne(
    @Param('id', ParseUUIDPipe) bookId: string,
    @CurrentUser() actor: BookActor,
  ) {
    return this.booksService.findOne(bookId, actor);
  }

  @Patch(':id')
  @Roles(
    UserRole.PLATFORM_SUPER_ADMIN,
    UserRole.SCHOOL_ADMIN,
    UserRole.LIBRARIAN,
  )
  update(
    @Param('id', ParseUUIDPipe) bookId: string,
    @Body() dto: UpdateBookDto,
    @CurrentUser() actor: BookActor,
  ) {
    return this.booksService.update(bookId, dto, actor);
  }

  @Delete(':id')
  @Roles(
    UserRole.PLATFORM_SUPER_ADMIN,
    UserRole.SCHOOL_ADMIN,
    UserRole.LIBRARIAN,
  )
  remove(
    @Param('id', ParseUUIDPipe) bookId: string,
    @CurrentUser() actor: BookActor,
  ) {
    return this.booksService.remove(bookId, actor);
  }
}
