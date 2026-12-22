const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { test } = require('node:test');
const { NestFactory } = require('@nestjs/core');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { BannerView } = require('@sabbaken/relay');

test('canvas locales share geometry, assets and destinations and resolve their own text', async (t) => {
  const dataDir = mkdtempSync(join(tmpdir(), 'relay-canvas-'));
  process.env.RELAY_DATA_DIR = dataDir;
  process.env.RELAY_STUDIO_PASSWORD = 'integration-test';
  delete process.env.RELAY_STUDIO_PASSWORD_HASH;
  process.env.AI_GATEWAY_API_KEY = 'test-key';
  const realFetch = global.fetch;
  global.fetch = async (url, options) => {
    if (!String(url).startsWith('https://ai-gateway.vercel.sh/')) return realFetch(url, options);
    const request = JSON.parse(options.body);
    const input = JSON.parse(request.prompt.find(({ role }) => role === 'user').content[0].text);
    assert.deepEqual(input, { source: 'en', targets: ['pl'], texts: [{ name: 'iosButton', value: 'iOS' }, { name: 'buttonText', value: 'Android' }] });
    return Response.json({
      content: [{ type: 'text', text: JSON.stringify({ pl: ['Pobierz na iOS', 'Pobierz na Androida'] }) }],
      finishReason: { unified: 'stop', raw: 'stop' },
      usage: { inputTokens: { total: 20 }, outputTokens: { total: 10 } },
    });
  };
  t.after(() => { global.fetch = realFetch; });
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
    const authorization = `Bearer ${(await login.json()).token}`;
    const studio = (path, method = 'GET', body) => fetch(origin + '/studio/' + path, {
      method,
      headers: { authorization, ...(body && !(body instanceof FormData) && { 'Content-Type': 'application/json' }) },
      body: body && (body instanceof FormData ? body : JSON.stringify(body)),
    });
    const form = new FormData();
    form.append('file', new Blob([Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64')]), 'badge.gif');
    const upload = await studio('assets', 'POST', form);
    assert.equal(upload.status, 201);
    const asset = await upload.json();
    const [existing] = await (await studio('banners')).json();
    const base = {
      x: 8, y: 120, width: 80, height: 28, rotation: 5, assetId: null, alt: '',
      color: '#ffffff', fill: '#18181b', fontFamily: 'sans-serif',
      fontSize: 13, bold: true, padding: 3, radius: 4, align: 'center', fit: 'contain',
    };
    const shapes = [
      { ...base, id: 'rectangle', kind: 'rectangle', text: '', href: '', fill: '#abcdef' },
      { ...base, id: 'ellipse', kind: 'ellipse', text: '', href: '', fill: '#fedcba' },
    ];
    const layers = [
      { ...base, id: 'ios', name: 'iosButton', kind: 'button', contentAnchor: 'bottom-right', paddingX: 8, text: 'iOS', href: 'https://example.com/ios' },
      { ...base, id: 'android', kind: 'button', x: 105, text: 'Android', href: 'https://example.com/android' },
      { ...base, id: 'chrome', kind: 'image', x: 8, y: 170, text: '', alt: 'Chrome Web Store',
        assetId: asset.id, href: 'https://example.com/chrome' },
      ...shapes,
    ];
    const payload = {
      targetProductId: existing.targetProductId,
      format: 'square',
      draft: { ...existing.draft, translations: {}, logoId: null, imageId: null, layers },
    };
    const path = `banners/${existing.id}`;
    const saved = await studio(path, 'PUT', payload);
    assert.equal(saved.status, 200);
    assert.deepEqual((await saved.json()).draft.layers, layers);
    assert.equal((await studio(`assets/${asset.id}`, 'DELETE')).status, 409);
    const generated = await studio(path + '/translations', 'POST', { locale: 'pl' });
    assert.equal(generated.status, 200);
    const { draft } = await generated.json();
    assert.deepEqual(draft.layers[0], { ...layers[0], localizedText: { pl: 'Pobierz na iOS' } });
    draft.layers[0].localizedText.pl = 'Otwórz na iOS';
    draft.layers[0].y = 140;
    const published = await studio(path + '/publish', 'POST', { ...payload, draft });
    assert.equal(published.status, 201);
    assert.equal((await studio(path, 'PUT', { ...payload, draft: { ...payload.draft, layers: [] } })).status, 200);
    assert.equal((await studio(`assets/${asset.id}`, 'DELETE')).status, 409);

    const delivery = await fetch(origin + '/v1/banners?productId=product-a&format=square');
    const { banner } = await delivery.json();
    const expectedLayers = [{ ...layers[0], y: 140 }, ...layers.slice(1)];
    assert.deepEqual(banner.layers, expectedLayers);
    const localized = await fetch(origin + '/v1/banners?productId=product-a&format=square&locale=pl-PL');
    const { banner: polish } = await localized.json();
    assert.equal(polish.locale, 'pl');
    assert.deepEqual(polish.layers, [
      { ...expectedLayers[0], text: 'Otwórz na iOS' },
      { ...expectedLayers[1], text: 'Pobierz na Androida' },
      ...expectedLayers.slice(2),
    ]);
    assert.deepEqual(polish.layerAssets, banner.layerAssets);
    assert.equal(new URL(banner.layerAssets[asset.id]).pathname, `/media/${asset.id}`);
    const markup = renderToStaticMarkup(React.createElement(BannerView, { banner }));
    assert.equal(markup.match(/<a /g).length, 4);
    assert.ok(markup.includes(`href="${banner.destinationUrl}"`));
    assert.ok(markup.includes('position:absolute;inset:0'));
    for (const layer of layers.filter(({ href }) => href)) assert.ok(markup.includes(`href="${layer.href}"`));
    assert.ok(markup.includes('background:#abcdef'));
    assert.ok(markup.includes('background:#fedcba;border-radius:50%'));
    const polishOnly = {
      ...draft, sourceLocale: 'pl',
      layers: polish.layers,
    };
    assert.equal((await studio(path + '/publish', 'POST', { ...payload, draft: polishOnly })).status, 201);
    const englishRequest = await fetch(origin + '/v1/banners?productId=product-a&format=square&locale=en');
    const { banner: fallback } = await englishRequest.json();
    assert.equal(fallback.locale, 'pl');
    assert.deepEqual(fallback.layers, polish.layers);
    assert.ok(markup.includes('alt="Chrome Web Store"'));
    assert.ok(markup.includes('width:max-content'));
    assert.ok(markup.includes('translate(-100%, -100%)'));
    const invalid = await studio(path, 'PUT', {
      ...payload, draft: { ...payload.draft, layers: [{ ...layers[0], href: 'javascript:alert(1)' }] },
    });
    assert.equal(invalid.status, 400);
  } finally {
    await app?.close();
    rmSync(dataDir, { recursive: true, force: true });
  }
});
