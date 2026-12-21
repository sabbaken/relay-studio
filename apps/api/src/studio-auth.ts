import {
  Body, CanActivate, Controller, Delete, ExecutionContext, HttpCode, Injectable, Post,
  Req, ServiceUnavailableException, UnauthorizedException, UseGuards,
} from '@nestjs/common';
import { randomBytes, timingSafeEqual } from 'node:crypto';

@Injectable()
export class StudioAuth {
  private readonly sessions = new Map<string, number>();

  login(password: unknown) {
    const configured = process.env.RELAY_STUDIO_PASSWORD;
    if (!configured) throw new ServiceUnavailableException('Studio password is not configured');
    const expected = Buffer.from(configured);
    const supplied = Buffer.from(typeof password === 'string' ? password : '');
    if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) {
      throw new UnauthorizedException('Incorrect password');
    }
    const now = Date.now();
    for (const [token, expiry] of this.sessions) {
      if (expiry <= now) this.sessions.delete(token);
    }
    const token = randomBytes(32).toString('base64url');
    this.sessions.set(token, now + 8 * 60 * 60 * 1000);
    return { token };
  }

  token(request: { headers: { authorization?: string } }) {
    return request.headers.authorization?.match(/^Bearer (\S+)$/)?.[1] ?? '';
  }

  hasSession(token: string) {
    if ((this.sessions.get(token) ?? 0) > Date.now()) return true;
    this.sessions.delete(token);
    return false;
  }

  logout(token: string) {
    this.sessions.delete(token);
  }
}

@Injectable()
export class StudioGuard implements CanActivate {
  constructor(private readonly auth: StudioAuth) {}

  canActivate(context: ExecutionContext) {
    const token = this.auth.token(context.switchToHttp().getRequest());
    if (this.auth.hasSession(token)) return true;
    throw new UnauthorizedException('Sign in to Relay Studio');
  }
}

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
