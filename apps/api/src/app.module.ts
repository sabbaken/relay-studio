import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BannersController } from './banners.controller';
import { databaseOptions } from './database';
import { Banner } from './entities';

@Module({
  imports: [TypeOrmModule.forRootAsync({ useFactory: databaseOptions }), TypeOrmModule.forFeature([Banner])],
  controllers: [BannersController],
})
export class AppModule {}
