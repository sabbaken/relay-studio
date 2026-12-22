const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { test } = require('node:test');
const { NestFactory } = require('@nestjs/core');

test('deleting a product removes banners targeting it in draft or in production', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'relay-delete-'));
  process.env.RELAY_DATA_DIR = dataDir;
  process.env.RELAY_STUDIO_PASSWORD = 'integration-test';
  delete process.env.RELAY_STUDIO_PASSWORD_HASH;
  let app;
  try {
    execFileSync(process.execPath, [join(__dirname, '../apps/api/dist/seed.js')]);
    const { AppModule } = require('../apps/api/dist/app.module');
    app = await NestFactory.create(AppModule, { logger: false });
    await app.listen(0, '127.0.0.1');
    const base = await app.getUrl() + '/studio/';
    const headers = { 'Content-Type': 'application/json' };
    const request = (path, method = 'GET', body) => fetch(base + path, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
    });
    const login = await request('session', 'POST', { password: process.env.RELAY_STUDIO_PASSWORD });
    assert.equal(login.status, 200);
    headers.Authorization = `Bearer ${(await login.json()).token}`;

    const [published] = await (await request('banners')).json();
    const removed = published.publishedTargetProductId;
    const retained = published.targetProductId === removed ? 'product-a' : published.targetProductId;
    const input = { draft: published.draft, format: published.format };
    const update = await request(`banners/${published.id}`, 'PUT', { ...input, targetProductId: retained });
    assert.equal(update.status, 200, await update.text());
    const draft = await request('banners', 'POST', { ...input, targetProductId: removed });
    assert.equal(draft.status, 201);
    const keep = await request('banners', 'POST', { ...input, targetProductId: retained });
    assert.equal(keep.status, 201);
    const keepId = (await keep.json()).id;

    assert.equal((await request(`products/${removed}`, 'DELETE')).status, 204);
    assert.deepEqual((await (await request('banners')).json()).map(({ id }) => id), [keepId]);
    assert.deepEqual((await (await request('products')).json()).map(({ id }) => id), [retained]);
    assert.equal((await request(`products/${removed}`, 'DELETE')).status, 404);
  } finally {
    await app?.close();
    rmSync(dataDir, { recursive: true, force: true });
  }
});
