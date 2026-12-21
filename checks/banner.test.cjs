const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { mkdtempSync, rmSync } = require('node:fs');
const Module = require('node:module');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { test } = require('node:test');
const React = require('react');
const { act, create } = require('react-test-renderer');
const { NestFactory } = require('@nestjs/core');

// Exercise the compiled native entry point on Node with host stand-ins.
// A native device supplies the host components and Linking in an application.
const openedUrls = [];
const originalLoad = Module._load;
Module._load = function (name, ...args) {
  if (name === 'react-native') {
    return {
      Image: 'Image', Pressable: 'Pressable', Text: 'Text', View: 'View',
      Linking: { openURL: async (url) => openedUrls.push(url) },
    };
  }
  return originalLoad.call(this, name, ...args);
};
let native;
try {
  native = require('@your-scope/relay/native');
} finally {
  Module._load = originalLoad;
}
const web = require('@your-scope/relay');
global.IS_REACT_ACT_ENVIRONMENT = true;

async function renderBanner(Component, props) {
  let renderer;
  // Wait for this component's real HTTP response before flushing its update.
  const fetch = global.fetch;
  let settle;
  const fetched = new Promise((resolve) => { settle = resolve; });
  global.fetch = async (...args) => {
    try {
      const response = await fetch(...args);
      const json = await response.json();
      return { ok: response.ok, json: async () => json };
    } finally {
      settle();
    }
  };
  try {
    await act(async () => { renderer = create(React.createElement(Component, props)); });
    await act(async () => { await fetched; });
    return renderer;
  } finally {
    global.fetch = fetch;
  }
}

test('seeded public banner, locale fallback and platform components', async (t) => {
  process.env.RELAY_DATA_DIR = mkdtempSync(join(tmpdir(), 'relay-check-'));
  t.after(() => rmSync(process.env.RELAY_DATA_DIR, { recursive: true, force: true }));
  const seed = join(__dirname, '../apps/api/dist/seed.js');
  execFileSync(process.execPath, [seed]);
  execFileSync(process.execPath, [seed]);
  const { AppModule } = require('../apps/api/dist/app.module');
  const app = await NestFactory.create(AppModule, { logger: false });
  try {
    await app.listen(0, '127.0.0.1');
    const apiUrl = await app.getUrl();
    const request = (productId, locale, format = 'wide') => fetch(
      apiUrl + '/v1/banners?' + new URLSearchParams({ productId, locale, format }),
    );
    assert.equal((await (await request('product-a', 'pl-PL')).json()).banner.locale, 'pl');
    assert.equal((await (await request('product-a', 'it-IT')).json()).banner.locale, 'en');
    assert.deepEqual(await (await request('product-b', 'en')).json(), { banner: null });
    assert.deepEqual(await (await request('product-a', 'en', 'square')).json(), { banner: null });
    assert.equal((await request('product-a', 'en', 'invalid')).status, 400);
    const props = { apiUrl, productId: 'product-a', locale: 'pl-PL', format: 'wide' };
    const url = 'https://example.com/product-b';
    const webView = await renderBanner(web.RelayBanner, { ...props, className: 'home-banner' });
    assert.equal(webView.root.findByType('a').props.className, 'home-banner');
    assert.equal(webView.root.findByType('a').props.href, url);
    assert.match(JSON.stringify(webView.toJSON()), /Poznaj Product B/);
    await act(async () => webView.unmount());

    const style = { borderRadius: 12 };
    const nativeView = await renderBanner(native.RelayBanner, { ...props, style });
    const pressable = nativeView.root.findByType('Pressable');
    assert.equal(pressable.props.style[1], style);
    assert.match(JSON.stringify(nativeView.toJSON()), /Poznaj Product B/);
    pressable.props.onPress();
    assert.deepEqual(openedUrls, [url]);
    await act(async () => nativeView.unmount());

    for (const { RelayBanner } of [web, native]) {
      const excluded = await renderBanner(RelayBanner, { ...props, productId: 'product-b' });
      assert.equal(excluded.toJSON(), null);
      await act(async () => excluded.unmount());
    }
  } finally {
    await app.close();
  }
});
