import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { databaseOptions } from './database.options';
import { StudioWrites } from './studio-writes.service';

@Module({
  imports: [TypeOrmModule.forRootAsync({ useFactory: databaseOptions })],
  providers: [StudioWrites],
  exports: [StudioWrites],
})
export class DatabaseModule {}
