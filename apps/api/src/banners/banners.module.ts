import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Asset } from '../assets/entities/asset.entity';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../database/database.module';
import { BannerDelivery } from './banner-delivery.service';
import { BannerTranslator } from './banner-translator.service';
import { BannersController } from './banners.controller';
import { StudioBannersController } from './studio-banners.controller';
import { Banner } from './entities/banner.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Banner, Asset]), AuthModule, DatabaseModule],
  controllers: [BannersController, StudioBannersController],
  providers: [BannerDelivery, BannerTranslator],
})
export class BannersModule {}
