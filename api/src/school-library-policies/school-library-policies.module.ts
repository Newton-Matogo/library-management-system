import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { SchoolLibraryPoliciesController } from './school-library-policies.controller';
import { SchoolLibraryPoliciesService } from './school-library-policies.service';

@Module({
  imports: [AuthModule],
  controllers: [SchoolLibraryPoliciesController],
  providers: [SchoolLibraryPoliciesService],
})
export class SchoolLibraryPoliciesModule {}
