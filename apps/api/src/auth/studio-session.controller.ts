import { Body, Controller, Delete, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import { StudioAuth } from './studio-auth.service';
import { StudioGuard } from './studio.guard';

@Controller('studio/session')
export class StudioSessionController {
  constructor(private readonly auth: StudioAuth) {}

  @Post()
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
