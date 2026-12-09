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
import { JwtAuthGuard } from '../auth/guards/jwt-auth/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles/roles.guard';
import { CurrentUser } from '../auth/decorators/current-user/current-user.decorator';
import { Roles } from '../auth/decorators/roles/roles.decorator';
import type { WaitlistActor } from './waitlists.service';
import { WaitlistsService } from './waitlists.service';
import { CreateWaitlistDto } from './dto/create-waitlist.dto';
import { NotifyWaitlistDto } from './dto/notify-waitlist.dto';

@Controller('waitlists')
@UseGuards(JwtAuthGuard, RolesGuard)
export class WaitlistsController {
  constructor(private readonly waitlistsService: WaitlistsService) {}

  @Post()
  @Roles(UserRole.STUDENT, UserRole.TEACHER)
  create(@Body() dto: CreateWaitlistDto, @CurrentUser() actor: WaitlistActor) {
    return this.waitlistsService.create(dto, actor);
  }

  @Get('mine')
  @Roles(UserRole.STUDENT, UserRole.TEACHER)
  findMine(@CurrentUser() actor: WaitlistActor) {
    return this.waitlistsService.findMine(actor);
  }

  @Get()
  @Roles(
    UserRole.PLATFORM_SUPER_ADMIN,
    UserRole.SCHOOL_ADMIN,
    UserRole.LIBRARIAN,
  )
  findAll(
    @CurrentUser() actor: WaitlistActor,
    @Query('schoolId', new ParseUUIDPipe({ optional: true }))
    schoolId?: string,
  ) {
    return this.waitlistsService.findAll(actor, schoolId);
  }

  @Patch(':id/cancel')
  @Roles(UserRole.STUDENT, UserRole.TEACHER)
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: WaitlistActor,
  ) {
    return this.waitlistsService.cancel(id, actor);
  }

  @Patch(':id/notify')
  @Roles(
    UserRole.PLATFORM_SUPER_ADMIN,
    UserRole.SCHOOL_ADMIN,
    UserRole.LIBRARIAN,
  )
  notify(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: NotifyWaitlistDto,
    @CurrentUser() actor: WaitlistActor,
  ) {
    return this.waitlistsService.notify(id, dto, actor);
  }

  @Patch(':id/accept')
  @Roles(UserRole.STUDENT, UserRole.TEACHER)
  accept(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: WaitlistActor,
  ) {
    return this.waitlistsService.accept(id, actor);
  }

  @Patch(':id/expire')
  @Roles(
    UserRole.PLATFORM_SUPER_ADMIN,
    UserRole.SCHOOL_ADMIN,
    UserRole.LIBRARIAN,
  )
  expire(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: WaitlistActor,
  ) {
    return this.waitlistsService.expire(id, actor);
  }
}
