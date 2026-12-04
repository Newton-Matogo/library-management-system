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
import { LibrariesService } from './libraries.service';
import type { LibraryActor } from './libraries.service';
import { CreateLibraryDto } from './dto/create-library.dto';
import { UpdateLibraryDto } from './dto/update-library.dto';
import { AssignLibrarianDto } from './dto/assign-librarian.dto';
import { ReplaceLibrarianDto } from './dto/replace-librarian.dto';

@Controller('libraries')
@UseGuards(JwtAuthGuard, RolesGuard)
export class LibrariesController {
  constructor(private readonly librariesService: LibrariesService) {}

  @Post()
  @Roles(UserRole.PLATFORM_SUPER_ADMIN, UserRole.SCHOOL_ADMIN)
  create(@Body() dto: CreateLibraryDto, @CurrentUser() actor: LibraryActor) {
    return this.librariesService.create(dto, actor);
  }

  @Get()
  @Roles(UserRole.PLATFORM_SUPER_ADMIN, UserRole.SCHOOL_ADMIN)
  findAll(
    @CurrentUser() actor: LibraryActor,
    @Query('schoolId') schoolId?: string,
  ) {
    return this.librariesService.findAll(actor, schoolId);
  }

  @Get('my')
  @Roles(UserRole.LIBRARIAN)
  findMine(@CurrentUser() actor: LibraryActor) {
    return this.librariesService.findMine(actor);
  }

  @Get(':id/assignments')
  @Roles(UserRole.PLATFORM_SUPER_ADMIN, UserRole.SCHOOL_ADMIN)
  findAssignments(
    @Param('id', ParseUUIDPipe) libraryId: string,
    @CurrentUser() actor: LibraryActor,
  ) {
    return this.librariesService.findAssignments(libraryId, actor);
  }

  @Post(':id/assignments')
  @Roles(UserRole.PLATFORM_SUPER_ADMIN, UserRole.SCHOOL_ADMIN)
  assignLibrarian(
    @Param('id', ParseUUIDPipe) libraryId: string,
    @Body() dto: AssignLibrarianDto,
    @CurrentUser() actor: LibraryActor,
  ) {
    return this.librariesService.assignLibrarian(libraryId, dto.userId, actor);
  }

  @Post(':id/assignments/replace')
  @Roles(UserRole.PLATFORM_SUPER_ADMIN, UserRole.SCHOOL_ADMIN)
  replaceLibrarian(
    @Param('id', ParseUUIDPipe) libraryId: string,
    @Body() dto: ReplaceLibrarianDto,
    @CurrentUser() actor: LibraryActor,
  ) {
    return this.librariesService.replaceLibrarian(libraryId, dto, actor);
  }

  @Delete(':id/assignments/:userId')
  @Roles(UserRole.PLATFORM_SUPER_ADMIN, UserRole.SCHOOL_ADMIN)
  removeLibrarian(
    @Param('id', ParseUUIDPipe) libraryId: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @CurrentUser() actor: LibraryActor,
  ) {
    return this.librariesService.removeLibrarian(libraryId, userId, actor);
  }

  @Get(':id')
  @Roles(
    UserRole.PLATFORM_SUPER_ADMIN,
    UserRole.SCHOOL_ADMIN,
    UserRole.LIBRARIAN,
  )
  findOne(
    @Param('id', ParseUUIDPipe) libraryId: string,
    @CurrentUser() actor: LibraryActor,
  ) {
    return this.librariesService.findOne(libraryId, actor);
  }

  @Patch(':id')
  @Roles(UserRole.PLATFORM_SUPER_ADMIN, UserRole.SCHOOL_ADMIN)
  update(
    @Param('id', ParseUUIDPipe) libraryId: string,
    @Body() dto: UpdateLibraryDto,
    @CurrentUser() actor: LibraryActor,
  ) {
    return this.librariesService.update(libraryId, dto, actor);
  }
}
