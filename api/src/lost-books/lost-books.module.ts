import { Module } from '@nestjs/common';
import { LostBooksController } from './lost-books.controller';
import { LostBooksService } from './lost-books.service';

@Module({
  controllers: [LostBooksController],
  providers: [LostBooksService],
  exports: [LostBooksService],
})
export class LostBooksModule {}
