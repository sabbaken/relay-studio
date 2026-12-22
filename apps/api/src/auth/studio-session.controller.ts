import { Body, Controller, Delete, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import { minutes, Throttle } from '@nestjs/throttler';
import { StudioAuth } from './studio-auth.service';
import { StudioGuard } from './studio.guard';

@Controller('studio/session')
export class StudioSessionController {
  constructor(private readonly auth: StudioAuth) {}

  @Post()
  @Throttle({ default: { limit: 5, ttl: minutes(15) } })
  @HttpCode(200)
  login(@Body('password') password: unknown) {
    return this.auth.login(password);
  }

  @Delete()
  @HttpCode(204)
  @UseGuards(StudioGuard)
  logout(@Req() request: { headers: { authorization?: string } }) {
    this.auth.logout(this.auth.token(request));
  }
}
