import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '../../generated/prisma/client';
import { CurrentUser } from '../auth/decorators/current-user/current-user.decorator';
import { Roles } from '../auth/decorators/roles/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles/roles.guard';
import { GenresService } from './genres.service';
import type { GenreActor } from './genres.service';
import { CreateGenreDto } from './dto/create-genre.dto';
import { UpdateGenreDto } from './dto/update-genre.dto';

@Controller('genres')
@UseGuards(JwtAuthGuard, RolesGuard)
export class GenresController {
  constructor(private readonly genresService: GenresService) {}

  @Post()
  @Roles(
    UserRole.PLATFORM_SUPER_ADMIN,
    UserRole.SCHOOL_ADMIN,
    UserRole.LIBRARIAN,
  )
  create(
    @Body() dto: CreateGenreDto,
    @CurrentUser() actor: GenreActor,
  ) {
    return this.genresService.create(dto, actor);
  }

  @Get()
  @Roles(
    UserRole.PLATFORM_SUPER_ADMIN,
    UserRole.SCHOOL_ADMIN,
    UserRole.LIBRARIAN,
    UserRole.TEACHER,
    UserRole.STUDENT,
  )
  findAll(@CurrentUser() actor: GenreActor) {
    return this.genresService.findAll(actor);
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
    @Param('id', ParseUUIDPipe) genreId: string,
    @CurrentUser() actor: GenreActor,
  ) {
    return this.genresService.findOne(genreId, actor);
  }

  @Patch(':id')
  @Roles(
    UserRole.PLATFORM_SUPER_ADMIN,
    UserRole.SCHOOL_ADMIN,
    UserRole.LIBRARIAN,
  )
  update(
    @Param('id', ParseUUIDPipe) genreId: string,
    @Body() dto: UpdateGenreDto,
    @CurrentUser() actor: GenreActor,
  ) {
    return this.genresService.update(genreId, dto, actor);
  }

  @Delete(':id')
  @Roles(
    UserRole.PLATFORM_SUPER_ADMIN,
    UserRole.SCHOOL_ADMIN,
    UserRole.LIBRARIAN,
  )
  remove(
    @Param('id', ParseUUIDPipe) genreId: string,
    @CurrentUser() actor: GenreActor,
  ) {
    return this.genresService.remove(genreId, actor);
  }
}
