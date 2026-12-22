import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { StudioAuth } from './studio-auth.service';

@Injectable()
export class StudioGuard implements CanActivate {
  constructor(private readonly auth: StudioAuth) {}

  canActivate(context: ExecutionContext) {
    const token = this.auth.token(context.switchToHttp().getRequest());
    if (this.auth.hasSession(token)) return true;
    throw new UnauthorizedException('Sign in to Relay Studio');
  }
}
