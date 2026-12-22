const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { DataSource } = require('typeorm');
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
const nativeStorage = new Map();
const originalLoad = Module._load;
Module._load = function (name, ...args) {
  if (name === 'react-native-get-random-values') return {};
  if (name === '@react-native-async-storage/async-storage') {
    return { getItem: async (key) => nativeStorage.get(key), setItem: async (key, value) => nativeStorage.set(key, value) };
  }
  if (name === 'react-native') {
    return {
      Image: 'Image', Pressable: 'Pressable', Text: 'Text', View: 'View',
      AppState: { currentState: 'active' }, useWindowDimensions: () => ({ width: 400, height: 800 }),
      Linking: { openURL: async (url) => openedUrls.push(url) },
    };
  }
  return originalLoad.call(this, name, ...args);
};
let native;
try {
  native = require('@sabbaken/relay/native');
} finally {
  Module._load = originalLoad;
}
const web = require('@sabbaken/relay');
global.IS_REACT_ACT_ENVIRONMENT = true;

async function renderBanner(Component, props, createNodeMock) {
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
    await act(async () => { renderer = create(React.createElement(Component, props), { createNodeMock }); });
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
    const browserStorage = new Map();
    const browserDocument = { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };
    Object.defineProperty(global, 'localStorage', {
      configurable: true, value: {
        getItem: (key) => browserStorage.get(key),
        setItem: (key, value) => browserStorage.set(key, value),
      },
    });
    let intersect;
    global.document = browserDocument;
    global.getComputedStyle = () => ({ visibility: 'visible' });
    global.IntersectionObserver = class {
      constructor(callback) { intersect = (ratio) => callback([{ isIntersecting: ratio > 0, intersectionRatio: ratio }]); }
      observe() {}
      disconnect() {}
    };
    const observed = [];
    const realFetch = global.fetch;
    global.fetch = (...args) => {
      const result = realFetch(...args);
      if (args[1]?.method === 'POST' && args[0].endsWith('/events')) {
        observed.push({ body: JSON.parse(args[1].body), result });
      }
      return result;
    };

    const webView = await renderBanner(web.RelayBanner, { ...props, className: 'home-banner' }, () => ({}));
    assert.equal(webView.root.findByType('a').props.className, 'home-banner');
    assert.equal(webView.root.findByType('a').props.href, url);
    assert.match(JSON.stringify(webView.toJSON()), /Poznaj Product B/);
    intersect(0);
    browserDocument.visibilityState = 'hidden';
    intersect(1);
    assert.deepEqual(observed, []);
    browserDocument.visibilityState = 'visible';
    intersect(1);
    intersect(1);
    webView.root.findByType('a').props.onClick();
    assert.deepEqual(observed.map(({ body }) => body.event), ['impression', 'click']);
    assert.equal(observed[0].body.clientId, browserStorage.get('relay.clientId'));
    assert.equal(observed[0].body.deliveryId, observed[1].body.deliveryId);
    for (const { result } of observed) assert.equal((await result).status, 204);
    observed.length = 0;
    await act(async () => webView.unmount());


    const style = { borderRadius: 12 };
    let nativeTop = 850;
    const nativeView = await renderBanner(native.RelayBanner, { ...props, style }, () => ({
      measureInWindow: (callback) => callback(0, nativeTop, 300, 100),
    }));
    assert.deepEqual(observed, []);
    nativeTop = 100;
    await new Promise((resolve) => setTimeout(resolve, 250));
    assert.deepEqual(observed.map(({ body }) => body.event), ['impression']);
    const pressable = nativeView.root.findByType('Pressable');
    assert.equal(pressable.props.style[1], style);
    assert.match(JSON.stringify(nativeView.toJSON()), /Poznaj Product B/);
    pressable.props.onPress();
    assert.deepEqual(openedUrls, [url]);
    assert.deepEqual(observed.map(({ body }) => body.event), ['impression', 'click']);
    assert.equal(observed[0].body.clientId, nativeStorage.get('relay.clientId'));
    for (const { result } of observed) assert.equal((await result).status, 204);
    global.fetch = realFetch;
    await act(async () => nativeView.unmount());

    for (const [platform, storage, buttonType, action] of [
      [web, browserStorage, 'button', 'onClick'],
      [native, nativeStorage, 'Pressable', 'onPress'],
    ]) {
      const dismissalProps = { ...props, dismissal: { hours: 1, label: 'Zamknij reklamę' } };
      const findClose = (renderer) => renderer.root.findAllByType(buttonType).find(({ props }) =>
        (props['aria-label'] ?? props.accessibilityLabel) === dismissalProps.dismissal.label);
      const view = await renderBanner(platform.RelayBanner, dismissalProps);
      const before = Date.now();
      await act(async () => findClose(view).props[action]());
      assert.equal(view.toJSON(), null);
      const key = [...storage.keys()].find((key) => key.startsWith('relay.dismissedUntil:'));
      const until = Number(storage.get(key));
      assert.ok(until >= before + 3_600_000 && until <= Date.now() + 3_600_000);
      await act(async () => view.unmount());

      const reopened = await renderBanner(platform.RelayBanner, dismissalProps);
      assert.equal(reopened.toJSON(), null);
      await act(async () => reopened.unmount());

      storage.set(key, String(before - 1));
      const expired = await renderBanner(platform.RelayBanner, dismissalProps);
      assert.ok(findClose(expired));
      await act(async () => expired.unmount());
    }

    const defaultRequests = [];
    global.fetch = async (url) => {
      defaultRequests.push(new URL(url));
      return Response.json({ banner: null });
    };
    try {
      for (const { RelayBanner } of [web, native]) {
        const view = await renderBanner(RelayBanner, { ...props, apiUrl: undefined });
        assert.equal(view.toJSON(), null);
        await act(async () => view.unmount());
      }
    } finally {
      global.fetch = realFetch;
    }
    assert.deepEqual(defaultRequests.map(({ origin, pathname }) => origin + pathname), [
      'https://relay.doublesubs.com/v1/banners',
      'https://relay.doublesubs.com/v1/banners',
    ]);

    assert.match(nativeStorage.get('relay.clientId'), /^[0-9a-f-]{36}$/);

    const data = app.get(DataSource);
    const { BannerDelivery, historyCutoff } = require('../apps/api/dist/banners/banner-delivery.service');
    const original = await data.getRepository('Banner').findOneByOrFail({});
    await data.getRepository('Banner').insert({ ...original, id: 'second-banner' });
    const clientId = randomUUID();
    const unknownClientId = randomUUID();
    const getDelivery = async () => {
      const response = await fetch(apiUrl + '/v1/banners?' + new URLSearchParams({
        productId: 'product-a', locale: 'en', format: 'wide', clientId,
      }));
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      return response.json();
    };
    const send = async (deliveryId, event, owner = clientId) => {
      const response = await fetch(apiUrl + '/v1/banners/events', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientId: owner, deliveryId, event }),
      });
      assert.equal(response.status, 204);
    };
    const counts = (id) => data.getRepository('Banner').findOneByOrFail({ id });
    const first = await getDelivery();
    const before = await counts(first.banner.id);
    assert.deepEqual(await data.query('SELECT * FROM banner_history WHERE clientId = ?', [clientId]), []);
    await send(first.deliveryId, 'impression', unknownClientId);
    assert.equal((await counts(first.banner.id)).impressions, before.impressions);
    await Promise.all([send(first.deliveryId, 'impression'), send(first.deliveryId, 'impression')]);
    await Promise.all([send(first.deliveryId, 'click'), send(first.deliveryId, 'click')]);
    const second = await getDelivery();
    assert.notEqual(second.banner.id, first.banner.id);
    assert.notEqual(second.deliveryId, first.deliveryId);
    await send(second.deliveryId, 'impression');
    await send(second.deliveryId, 'impression');
    const tied = await getDelivery();
    assert.ok([first.banner.id, second.banner.id].includes(tied.banner.id));
    await send(tied.deliveryId, 'impression');
    assert.notEqual((await getDelivery()).banner.id, tied.banner.id);
    const after = await counts(first.banner.id);
    assert.equal(after.impressions, before.impressions + (first.banner.id === tied.banner.id ? 2 : 1));
    assert.equal(after.clicks, before.clicks + 1);

    const cleanupDate = new Date('2026-05-31T12:15:00Z');
    const cutoff = historyCutoff(cleanupDate);
    assert.equal(new Date(cutoff).toISOString(), '2026-02-28T12:15:00.000Z');
    await data.query('UPDATE banner_clients SET lastUsedAt = ? WHERE id = ?', [cutoff, clientId]);
    await app.get(BannerDelivery).cleanup(cleanupDate);
    assert.equal((await data.query('SELECT id FROM banner_clients WHERE id = ?', [clientId])).length, 1);
    await data.query('UPDATE banner_clients SET lastUsedAt = ? WHERE id = ?', [cutoff - 1, clientId]);
    await app.get(BannerDelivery).cleanup(cleanupDate);
    for (const table of ['banner_history', 'banner_deliveries']) {
      assert.deepEqual(await data.query(`SELECT * FROM ${table} WHERE clientId = ?`, [clientId]), []);
    }
    await send(first.deliveryId, 'impression');
    assert.deepEqual(await counts(first.banner.id), after);
    await getDelivery();
    assert.equal((await data.query('SELECT id FROM banner_clients WHERE id = ?', [clientId])).length, 1);
    assert.deepEqual(await data.query('SELECT * FROM banner_history WHERE clientId = ?', [clientId]), []);

    for (const { RelayBanner } of [web, native]) {
      const excluded = await renderBanner(RelayBanner, { ...props, productId: 'product-b' });
      assert.equal(excluded.toJSON(), null);
      await act(async () => excluded.unmount());
    }
  } finally {
    await app.close();
  }
});
