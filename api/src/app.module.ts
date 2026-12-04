import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { SchoolsModule } from './schools/schools.module';
import { LibrariesModule } from './libraries/libraries.module';
import { UsersModule } from './users/users.module';
import { InvitationsModule } from './invitations/invitations.module';
import { GenresModule } from './genres/genres.module';
import { BooksModule } from './books/books.module';
import { BookCopiesModule } from './book-copies/book-copies.module';

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    SchoolsModule,
    LibrariesModule,
    UsersModule,
    InvitationsModule,
    GenresModule,
    BooksModule,
    BookCopiesModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
