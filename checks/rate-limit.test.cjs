const assert = require('node:assert/strict');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { test } = require('node:test');
const { NestFactory } = require('@nestjs/core');

test('Studio login and public API enforce separate request limits', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'relay-rate-limit-'));
  process.env.RELAY_DATA_DIR = dataDir;
  process.env.RELAY_STUDIO_PASSWORD = 'integration-test';
  delete process.env.RELAY_STUDIO_PASSWORD_HASH;
  let app;
  try {
    const { AppModule } = require('../apps/api/dist/app.module');
    app = await NestFactory.create(AppModule, { logger: false });
    await app.listen(0, '127.0.0.1');
    const base = await app.getUrl();
    const login = (password) => fetch(base + '/studio/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });

    for (let attempt = 0; attempt < 5; attempt++) {
      const response = await login('incorrect');
      assert.equal(response.status, 401);
      await response.text();
    }
    const blockedLogin = await login(process.env.RELAY_STUDIO_PASSWORD);
    assert.equal(blockedLogin.status, 429);
    assert.ok(Number(blockedLogin.headers.get('Retry-After')) > 0);
    await blockedLogin.text();

    const listBanners = () => fetch(base + '/v1/banners?productId=missing&format=strip');
    for (let attempt = 0; attempt < 120; attempt++) {
      const response = await listBanners();
      assert.equal(response.status, 200, await response.text());
    }
    const blockedRequest = await listBanners();
    assert.equal(blockedRequest.status, 429);
    assert.ok(Number(blockedRequest.headers.get('Retry-After')) > 0);
    await blockedRequest.text();
  } finally {
    await app?.close();
    rmSync(dataDir, { recursive: true, force: true });
  }
});
