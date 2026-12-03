import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user/current-user.decorator';
import type { UserActor } from '../users/users.service';
import { AcceptInvitationDto } from './dto/accept-invitation.dto';
import { CreateInvitationDto } from './dto/create-invitation.dto';
import { InvitationsService } from './invitations.service';

@Controller('invitations')
export class InvitationsController {
  constructor(private readonly invitationsService: InvitationsService) {}

  @Post('accept')
  accept(@Body() dto: AcceptInvitationDto) {
    return this.invitationsService.accept(dto.token, dto.password);
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  create(
    @Body() dto: CreateInvitationDto,
    @CurrentUser() actor: UserActor,
  ) {
    return this.invitationsService.create(dto, actor);
  }

  @Get()
  @UseGuards(JwtAuthGuard)
  findAll(@CurrentUser() actor: UserActor) {
    return this.invitationsService.findAll(actor);
  }

  @Post(':id/revoke')
  @UseGuards(JwtAuthGuard)
  revoke(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: UserActor,
  ) {
    return this.invitationsService.revoke(id, actor);
  }
}