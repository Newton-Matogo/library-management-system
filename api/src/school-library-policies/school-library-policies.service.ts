import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, SchoolStatus, UserRole } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateSchoolLibraryPolicyDto } from './dto/create-school-library-policy.dto';
import { UpdateSchoolLibraryPolicyDto } from './dto/update-school-library-policy.dto';

export interface SchoolLibraryPolicyActor {
  id: string;
  role: UserRole;
  schoolId: string | null;
}

@Injectable()
export class SchoolLibraryPoliciesService {
  constructor(private readonly prisma: PrismaService) {}

  private getTargetSchoolId(
    actor: SchoolLibraryPolicyActor,
    requestedSchoolId?: string,
  ): string {
    if (actor.role === UserRole.PLATFORM_SUPER_ADMIN) {
      if (!requestedSchoolId) {
        throw new ForbiddenException(
          'A school ID is required to manage a school policy',
        );
      }

      return requestedSchoolId;
    }

    if (!actor.schoolId) {
      throw new ForbiddenException('Your account is not assigned to a school');
    }

    if (requestedSchoolId && requestedSchoolId !== actor.schoolId) {
      throw new ForbiddenException('You cannot access another school policy');
    }

    return actor.schoolId;
  }

  private assertCanView(actor: SchoolLibraryPolicyActor): void {
    if (
      actor.role !== UserRole.PLATFORM_SUPER_ADMIN &&
      actor.role !== UserRole.SCHOOL_ADMIN &&
      actor.role !== UserRole.LIBRARIAN
    ) {
      throw new ForbiddenException('You cannot view school library policies');
    }
  }

  private assertCanManage(actor: SchoolLibraryPolicyActor): void {
    if (
      actor.role !== UserRole.PLATFORM_SUPER_ADMIN &&
      actor.role !== UserRole.SCHOOL_ADMIN
    ) {
      throw new ForbiddenException(
        'Only school administrators can manage library policies',
      );
    }
  }

  private async ensureSchoolExists(schoolId: string): Promise<void> {
    const school = await this.prisma.school.findUnique({
      where: { id: schoolId },
      select: { id: true, status: true },
    });

    if (!school) {
      throw new NotFoundException('School not found');
    }

    if (school.status !== SchoolStatus.ACTIVE) {
      throw new ForbiddenException(
        'Library policies cannot be managed for an inactive school',
      );
    }
  }

  async create(
    actor: SchoolLibraryPolicyActor,
    dto: CreateSchoolLibraryPolicyDto,
    requestedSchoolId?: string,
  ) {
    this.assertCanManage(actor);

    const schoolId = this.getTargetSchoolId(actor, requestedSchoolId);

    await this.ensureSchoolExists(schoolId);

    try {
      return await this.prisma.schoolLibraryPolicy.create({
        data: {
          schoolId,
          ...dto,
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('This school already has a library policy');
      }

      throw error;
    }
  }

  async findOne(actor: SchoolLibraryPolicyActor, requestedSchoolId?: string) {
    this.assertCanView(actor);

    const schoolId = this.getTargetSchoolId(actor, requestedSchoolId);

    const policy = await this.prisma.schoolLibraryPolicy.findUnique({
      where: { schoolId },
    });

    if (!policy) {
      throw new NotFoundException(
        'Library policy has not been created for this school',
      );
    }

    return policy;
  }

  async update(
    actor: SchoolLibraryPolicyActor,
    dto: UpdateSchoolLibraryPolicyDto,
    requestedSchoolId?: string,
  ) {
    this.assertCanManage(actor);

    const schoolId = this.getTargetSchoolId(actor, requestedSchoolId);

    await this.ensureSchoolExists(schoolId);

    const existingPolicy = await this.prisma.schoolLibraryPolicy.findUnique({
      where: { schoolId },
      select: { id: true },
    });

    if (!existingPolicy) {
      throw new NotFoundException(
        'Library policy has not been created for this school',
      );
    }

    return this.prisma.schoolLibraryPolicy.update({
      where: { schoolId },
      data: dto,
    });
  }
}
