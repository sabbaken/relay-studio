import { Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

@Injectable()
export class StudioAuth {
  private readonly sessions = new Map<string, number>();

  async login(password: unknown) {
    const hash = process.env.RELAY_STUDIO_PASSWORD_HASH;
    const supplied = typeof password === 'string' ? password : '';
    const matches = hash === undefined
      ? this.matchesLegacyPassword(supplied)
      : await this.matchesPasswordHash(supplied, hash);
    if (!matches) throw new UnauthorizedException('Incorrect password');

    const now = Date.now();
    for (const [token, expiry] of this.sessions) {
      if (expiry <= now) this.sessions.delete(token);
    }
    const token = randomBytes(32).toString('base64url');
    this.sessions.set(token, now + 8 * 60 * 60 * 1000);
    return { token };
  }

  private async matchesPasswordHash(password: string, hash: string) {
    const parts = /^scrypt:([0-9a-f]{32}):([0-9a-f]{64})$/.exec(hash);
    if (!parts) throw new ServiceUnavailableException('Invalid Studio password hash');
    const salt = Buffer.from(parts[1], 'hex');
    const expected = Buffer.from(parts[2], 'hex');
    const supplied = await new Promise<Buffer>((resolve, reject) => {
      scrypt(password, salt, expected.length, {
        N: 2 ** 17,
        r: 8,
        p: 1,
        maxmem: 160 * 1024 * 1024,
      }, (error, key) => {
        if (error) reject(error);
        else resolve(key);
      });
    });
    return timingSafeEqual(expected, supplied);
  }

  private matchesLegacyPassword(password: string) {
    const configured = process.env.RELAY_STUDIO_PASSWORD;
    if (!configured) throw new ServiceUnavailableException('Studio password is not configured');
    const expected = Buffer.from(configured);
    const supplied = Buffer.from(password);
    return expected.length === supplied.length && timingSafeEqual(expected, supplied);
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
