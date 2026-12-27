import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';

async function main() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { cors: true });
  const trustedProxies = process.env.RELAY_TRUSTED_PROXIES?.split(',')
    .map((proxy) => proxy.trim())
    .filter(Boolean);
  if (trustedProxies?.length) {
    app.set('trust proxy', trustedProxies);
  }

  app.enableShutdownHooks();
  await app.listen(Number(process.env.PORT ?? 30087), process.env.HOST ?? '0.0.0.0');
}

void main();
