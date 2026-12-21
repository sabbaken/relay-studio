const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { test } = require('node:test');
const { NestFactory } = require('@nestjs/core');
const { supportedLocales } = require('@relay/contracts');

test('Studio translates saved copy and only publishes translations on demand', async (t) => {
  process.env.RELAY_DATA_DIR = mkdtempSync(join(tmpdir(), 'relay-translations-'));
  process.env.RELAY_STUDIO_PASSWORD = 'test-password';
  process.env.AI_GATEWAY_API_KEY = 'test-key';
  t.after(() => rmSync(process.env.RELAY_DATA_DIR, { recursive: true, force: true }));
  execFileSync(process.execPath, [join(__dirname, '../apps/api/dist/seed.js')]);

  let gatewayCalls = 0;
  let invalidOutput = false;
  const fetch = global.fetch;
  global.fetch = async (url, options) => {
    if (!String(url).startsWith('https://ai-gateway.vercel.sh/')) return fetch(url, options);
    gatewayCalls++;
    const request = JSON.parse(options.body);
    const input = JSON.parse(request.prompt.find(({ role }) => role === 'user').content[0].text);
    assert.equal(input.copy.title, 'Latest saved headline');
    assert.equal(input.source.code, 'en');
    const copy = Object.fromEntries(input.targets.map(({ code }) => [code, {
      title: invalidOutput ? 'x'.repeat(101) : `Generated ${code} ${gatewayCalls}`,
      description: '',
      buttonText: 'Open',
    }]));
    return Response.json({
      content: [{ type: 'text', text: JSON.stringify(copy) }],
      finishReason: { unified: 'stop', raw: 'stop' },
      usage: { inputTokens: { total: 20 }, outputTokens: { total: 10 } },
    });
  };
  t.after(() => { global.fetch = fetch; });

  const { AppModule } = require('../apps/api/dist/app.module');
  const app = await NestFactory.create(AppModule, { logger: false });
  try {
    await app.listen(0, '127.0.0.1');
    const origin = await app.getUrl();
    const publicBanner = async () => (await (await fetch(
      origin + '/v1/banners?productId=product-a&format=wide&locale=pl-PL',
    )).json()).banner;
    let token;
    const studio = (path, method, body) => fetch(origin + '/studio/' + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const path = 'banners/meet-product-b';
    const generate = (body) => studio(path + '/translations', 'POST', body);
    assert.equal((await generate({})).status, 401);
    token = (await (await studio('session', 'POST', { password: process.env.RELAY_STUDIO_PASSWORD })).json()).token;
    const [initial] = await (await studio('banners')).json();
    initial.draft.translations.en.title = 'Latest saved headline';
    initial.draft.translations.en.description = '';
    assert.equal((await studio(path, 'PUT', initial)).status, 200);

    const generation = await generate({});
    assert.equal(generation.status, 200);
    const generated = await generation.json();
    assert.deepEqual(Object.keys(generated.draft.translations).sort(), supportedLocales.map(({ code }) => code).sort());
    assert.equal(generated.draft.translations.pl.title, 'Generated pl 1');
    assert.deepEqual(generated.published, initial.published);
    assert.equal((await publicBanner()).copy.title, 'Poznaj Product B');

    const regenerated = await (await generate({ locale: 'pl' })).json();
    assert.equal(regenerated.draft.translations.pl.title, 'Generated pl 2');
    assert.deepEqual(regenerated.draft.translations.de, generated.draft.translations.de);
    invalidOutput = true;
    assert.equal((await generate({ locale: 'pl' })).status, 502);
    const [afterFailure] = await (await studio('banners')).json();
    assert.deepEqual(afterFailure.draft, regenerated.draft);
    regenerated.draft.translations.pl.title = 'Ręczna korekta';
    assert.equal((await studio(path, 'PUT', regenerated)).status, 200);
    assert.equal((await publicBanner()).copy.title, 'Poznaj Product B');
    assert.equal((await studio(path + '/publish', 'POST', regenerated)).status, 201);
    assert.equal((await publicBanner()).copy.title, 'Ręczna korekta');

    assert.equal((await generate({ locale: 'en' })).status, 400);
    regenerated.draft.template = 'image-only';
    assert.equal((await studio(path, 'PUT', regenerated)).status, 200);
    assert.equal((await generate({})).status, 400);
    assert.equal(gatewayCalls, 3);
    assert.equal((await publicBanner()).copy.title, 'Ręczna korekta');
  } finally {
    await app.close();
  }
});
