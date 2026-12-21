import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AssetsController } from './assets.controller';
import { BannersController } from './banners.controller';
import { databaseOptions } from './database';
import { Asset, Banner, Product } from './entities';
import { StudioAuth, StudioGuard, StudioSessionController } from './studio-auth';
import { StudioController } from './studio.controller';
import { BannerTranslator } from './banner-translator';
import { BannerDelivery } from './banner-delivery';
import { StudioWrites } from './studio-writes';

@Module({
  imports: [TypeOrmModule.forRootAsync({ useFactory: databaseOptions }), TypeOrmModule.forFeature([Asset, Banner, Product])],
  controllers: [BannersController, StudioController, StudioSessionController, AssetsController],
  providers: [StudioAuth, StudioGuard, StudioWrites, BannerTranslator, BannerDelivery],
})
export class AppModule {}
