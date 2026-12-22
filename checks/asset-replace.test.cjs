const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { mkdtempSync, readdirSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { test } = require('node:test');
const { NestFactory } = require('@nestjs/core');

test('replacing a logo keeps the asset identity and updates an already published banner', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'relay-assets-'));
  process.env.RELAY_DATA_DIR = dataDir;
  process.env.RELAY_STUDIO_PASSWORD = 'integration-test';
  process.env.RELAY_MEDIA_CACHE_MAX_AGE = '3600';
  delete process.env.RELAY_STUDIO_PASSWORD_HASH;
  let app;
  try {
    execFileSync(process.execPath, [join(__dirname, '../apps/api/dist/seed.js')]);
    const { AppModule } = require('../apps/api/dist/app.module');
    app = await NestFactory.create(AppModule, { logger: false });
    await app.listen(0, '127.0.0.1');
    const origin = await app.getUrl();
    const login = await fetch(origin + '/studio/session', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: process.env.RELAY_STUDIO_PASSWORD }),
    });
    assert.equal(login.status, 200);
    const headers = { Authorization: `Bearer ${(await login.json()).token}` };
    const studio = (path, method = 'GET', body) => fetch(origin + '/studio/' + path, {
      method, body, headers: body && !(body instanceof FormData) ? { ...headers, 'Content-Type': 'application/json' } : headers,
    });

    const image = (name, bytes, type) => {
      const form = new FormData();
      form.append('file', new Blob([bytes], { type }), name);
      return form;
    };
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P8z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==', 'base64');
    const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');
    const upload = await studio('assets', 'POST', image('original-logo.png', png, 'image/png'));
    assert.equal(upload.status, 201);
    const asset = await upload.json();
    assert.equal(asset.name, 'original-logo.png');
    assert.deepEqual(readdirSync(join(dataDir, 'media')), [asset.id]);

    const productPath = 'products/product-b';
    const product = (await (await studio('products')).json()).find(({ id }) => id === 'product-b');
    const productFields = { name: product.name, url: product.url };
    assert.equal(product.logoId, null);
    const setLogo = (logoId) => studio(productPath, 'PUT', JSON.stringify({ ...productFields, logoId }));
    assert.equal((await setLogo('missing-image')).status, 400);
    const assigned = await setLogo(asset.id);
    assert.equal(assigned.status, 200);
    assert.equal((await assigned.json()).logoId, asset.id);
    assert.equal((await studio(`assets/${asset.id}`, 'DELETE')).status, 409);
    const edit = await studio(productPath, 'PUT', JSON.stringify(productFields));
    assert.equal((await edit.json()).logoId, asset.id);
    assert.equal((await (await setLogo(null)).json()).logoId, null);
    assert.equal((await setLogo(asset.id)).status, 200);

    const [existing] = await (await studio('banners')).json();
    const published = await studio(`banners/${existing.id}/publish`, 'POST', JSON.stringify({
      targetProductId: existing.targetProductId,
      format: existing.format,
      draft: { ...existing.draft, logoId: asset.id },
    }));
    assert.equal(published.status, 201);

    const delivery = async () => (await (await fetch(origin + '/v1/banners?productId=product-a&format=wide')).json()).banner;
    const before = await delivery();
    assert.equal(new URL(before.logoUrl).pathname, `/media/${asset.id}`);
    assert.equal(new URL(before.logoUrl).searchParams.get('v'), asset.id);
    const original = await fetch(before.logoUrl);
    assert.equal(original.headers.get('cache-control'), 'private, max-age=3600');
    assert.deepEqual(Buffer.from(await original.arrayBuffer()), png);
    const unversioned = await fetch(new URL(`/media/${asset.id}`, origin));
    assert.equal(unversioned.headers.get('cache-control'), 'no-cache');
    await unversioned.arrayBuffer();
    const invalid = await studio(`assets/${asset.id}`, 'PUT', image('bad.png', 'invalid', 'image/png'));
    assert.equal(invalid.status, 400);
    assert.deepEqual(Buffer.from(await (await fetch(before.logoUrl)).arrayBuffer()), png);

    const rename = await studio(`assets/${asset.id}`, 'PATCH', JSON.stringify({ name: '  Brand logo  ' }));
    assert.equal(rename.status, 200);
    const renamed = { ...asset, name: 'Brand logo' };
    assert.deepEqual(await rename.json(), renamed);
    assert.deepEqual(await (await studio('assets')).json(), [renamed]);
    assert.deepEqual(readdirSync(join(dataDir, 'media')), [asset.id]);
    assert.equal((await delivery()).logoUrl, before.logoUrl);
    const invalidName = await studio(`assets/${asset.id}`, 'PATCH', JSON.stringify({ name: '   ' }));
    assert.equal(invalidName.status, 400);

    const replace = await studio(`assets/${asset.id}`, 'PUT', image('replacement.gif', gif, 'image/gif'));
    assert.equal(replace.status, 200);
    const updated = await replace.json();
    assert.equal(updated.id, asset.id);
    assert.equal((await (await studio('products')).json()).find(({ id }) => id === 'product-b').logoId, asset.id);
    assert.equal(updated.name, renamed.name);
    assert.equal(updated.mimeType, 'image/gif');
    assert.deepEqual(readdirSync(join(dataDir, 'media')), [updated.revision]);

    const after = await delivery();
    assert.equal(after.id, before.id);
    assert.equal(new URL(after.logoUrl).pathname, new URL(before.logoUrl).pathname);
    assert.notEqual(after.logoUrl, before.logoUrl);
    assert.equal(JSON.stringify(after).includes(asset.name), false);
    for (const url of [before.logoUrl, after.logoUrl]) {
      const media = await fetch(url);
      assert.equal(media.headers.get('cache-control'), url === after.logoUrl ? 'private, max-age=3600' : 'no-cache');
      assert.equal(media.headers.get('content-type'), 'image/gif');
      assert.deepEqual(Buffer.from(await media.arrayBuffer()), gif);
    }
  } finally {
    await app?.close();
    rmSync(dataDir, { recursive: true, force: true });
  }
});
