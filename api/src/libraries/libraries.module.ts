import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { LibrariesController } from './libraries.controller';
import { LibrariesService } from './libraries.service';

@Module({
  imports: [AuthModule],
  controllers: [LibrariesController],
  providers: [LibrariesService],
})
export class LibrariesModule {}