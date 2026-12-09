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
import { SchoolLibraryPoliciesModule } from './school-library-policies/school-library-policies.module';
import { BorrowRequestsModule } from './borrow-requests/borrow-requests.module';
import { WaitlistsModule } from './waitlists/waitlists.module';
import { LoansModule } from './loans/loans.module';
import { FinesModule } from './fines/fines.module';
import { LostBooksModule } from './lost-books/lost-books.module';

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
    SchoolLibraryPoliciesModule,
    BorrowRequestsModule,
    WaitlistsModule,
    LoansModule,
    FinesModule,
    LostBooksModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
