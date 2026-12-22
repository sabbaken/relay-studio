import { Module } from '@nestjs/common';
import { StudioAuth } from './studio-auth.service';
import { StudioGuard } from './studio.guard';
import { StudioSessionController } from './studio-session.controller';

@Module({
  controllers: [StudioSessionController],
  providers: [StudioAuth, StudioGuard],
  exports: [StudioAuth, StudioGuard],
})
export class AuthModule {}
