import { Module } from '@nestjs/common';
import { AssetsModule } from './assets/assets.module';
import { AuthModule } from './auth/auth.module';
import { BannersModule } from './banners/banners.module';
import { DatabaseModule } from './database/database.module';
import { ProductsModule } from './products/products.module';

@Module({
  imports: [DatabaseModule, AuthModule, ProductsModule, BannersModule, AssetsModule],
})
export class AppModule {}
