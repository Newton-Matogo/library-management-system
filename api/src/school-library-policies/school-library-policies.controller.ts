import {
  Body,
  Controller,
  Get,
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
import {
  SchoolLibraryPoliciesService,

} from './school-library-policies.service';
import type { SchoolLibraryPolicyActor } from './school-library-policies.service';
import { CreateSchoolLibraryPolicyDto } from './dto/create-school-library-policy.dto';
import { UpdateSchoolLibraryPolicyDto } from './dto/update-school-library-policy.dto';

@Controller('school-library-policies')
@UseGuards(JwtAuthGuard, RolesGuard)
export class SchoolLibraryPoliciesController {
  constructor(
    private readonly policiesService: SchoolLibraryPoliciesService,
  ) {}

  @Post()
  @Roles(UserRole.PLATFORM_SUPER_ADMIN, UserRole.SCHOOL_ADMIN)
  create(
    @Body() dto: CreateSchoolLibraryPolicyDto,
    @CurrentUser() actor: SchoolLibraryPolicyActor,
    @Query('schoolId', new ParseUUIDPipe({ optional: true })) schoolId?: string,
  ) {
    return this.policiesService.create(actor, dto, schoolId);
  }

  @Get()
  @Roles(
    UserRole.PLATFORM_SUPER_ADMIN,
    UserRole.SCHOOL_ADMIN,
    UserRole.LIBRARIAN,
  )
  findOne(
    @CurrentUser() actor: SchoolLibraryPolicyActor,
    @Query('schoolId', new ParseUUIDPipe({ optional: true }))
    schoolId?: string,
  ) {
    return this.policiesService.findOne(actor, schoolId);
  }

  @Patch()
  @Roles(UserRole.PLATFORM_SUPER_ADMIN, UserRole.SCHOOL_ADMIN)
  update(
    @Body() dto: UpdateSchoolLibraryPolicyDto,
    @CurrentUser() actor: SchoolLibraryPolicyActor,
    @Query('schoolId', new ParseUUIDPipe({ optional: true }))
    schoolId?: string,
  ) {
    return this.policiesService.update(actor, dto, schoolId);
  }
}


