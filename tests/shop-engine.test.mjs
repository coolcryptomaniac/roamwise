import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRODUCT_TYPES, LIMITS, productFromDesign, mergeCatalogue, salesStats, lifecycle, popularity } from '../worker/lib/shop-engine-core.js';
import { catalogueFor, recordShippedOrder, runShopEngineCron, handleShopClick, popularFor, _test } from '../worker/lib/shop-engine.js';
import { buildQikinkOrder } from '../worker/lib/qikink-core.js';
import { priceCart } from '../worker/lib/shop-core.js';
import { SHOP_CATALOGUE } from '../worker/lib/shop-catalogue.js';

const BLANKS = { 'oversized-tee': [{ id: 'black-m', label: 'Black · M', sku: 'BLANK-TEE-BK-M' }], hoodie: [], tote: [] };
const NOW = Date.parse('2026-12-01T06:00:00Z');
const row = (o = {}) => ({
  id: 'auto-20261127-paanch-sitaare', product_type: 'oversized-tee', title: 'Paanch Sitaare', tagline: 'Five stars, one road.',
  collection: 'trend', print_url: 'https://roamwise.co.in/media/r2/shop/designs/a/print.png',
  mockup_url: 'https://roamwise.co.in/media/r2/shop/designs/a/mockup.jpg', placement: 'back', print_w_in: 12, print_h_in: 14,
  status: 'live', qc_json: '{"passed":true}', created_at: '2026-11-27 05:00:00', live_at: '2026-11-27 05:30:00', ...o,
});

test('a live design on a configured blank becomes a product priced only by its type', () => {
  const p = productFromDesign(row({ price: 1 }), BLANKS);
  assert.equal(p.pricePaise, PRODUCT_TYPES['oversized-tee'].pricePaise);
  assert.equal(p.variants[0].qikinkSku, 'BLANK-TEE-BK-M');
  assert.equal(p.variants[0].design.link, row().print_url);
  assert.equal(p.auto, true);
});

test('nothing is sellable without blanks, with a bad id, non-https art or a non-live status', () => {
  assert.equal(productFromDesign(row(), { 'oversized-tee': [] }), null);
  assert.equal(productFromDesign(row({ id: 'almora-after-dark-hoodie' }), BLANKS), null);
  assert.equal(productFromDesign(row({ print_url: 'http://x.test/a.png' }), BLANKS), null);
  assert.equal(productFromDesign(row({ status: 'review' }), BLANKS), null);
  assert.equal(productFromDesign(row({ status: 'retired' }), BLANKS), null);
  assert.ok(productFromDesign(row({ status: 'retired' }), BLANKS, { includeRetired: true }));
});

test('merge keeps static products first and caps live auto designs', () => {
  const rows = Array.from({ length: LIMITS.maxLive + 5 }, (_, i) => row({ id: 'auto-20261127-d' + i }));
  const cat = mergeCatalogue(SHOP_CATALOGUE, rows, BLANKS);
  assert.equal(cat.products.length, SHOP_CATALOGUE.products.length + LIMITS.maxLive);
  assert.equal(mergeCatalogue(SHOP_CATALOGUE, [], BLANKS), SHOP_CATALOGUE);
  const priced = priceCart([{ id: 'auto-20261127-d0', variant: 'black-m', qty: 1 }], '263601', cat);
  assert.equal(priced.subtotalPaise, PRODUCT_TYPES['oversized-tee'].pricePaise);
});

test('Qikink line for an engine design prints the design on the blank', () => {
  const cat = mergeCatalogue(SHOP_CATALOGUE, [row()], BLANKS);
  const order = { orderId: 'RWS-ABCDEFGHJK', totalPaise: 98800, customer: { name: 'Asha Rawat', email: 'a@example.com', phone: '9999999999' },
    ship: { line1: 'Mall Road', city: 'Almora', pin: '263601', state: 'Uttarakhand' }, lines: [{ id: row().id, variant: 'black-m', qty: 1, unitPaise: 89900 }] };
  const skuFor = (l) => { const p = cat.products.find((x) => x.id === l.id); const v = p.variants.find((x) => x.id === l.variant); return v.design ? { sku: v.qikinkSku, design: v.design } : v.qikinkSku; };
  const { body, error } = buildQikinkOrder(order, skuFor);
  assert.equal(error, undefined);
  const li = body.line_items[0];
  assert.equal(li.search_from_my_products, 0);
  assert.equal(li.sku, 'BLANK-TEE-BK-M');
  assert.equal(li.designs[0].placement_sku, 'bk');
  assert.equal(li.designs[0].design_link, row().print_url);
  // static products are unchanged
  const st = buildQikinkOrder({ ...order, lines: [{ id: 'x', variant: 'y', qty: 1, unitPaise: 100 }] }, () => 'v-abc');
  assert.equal(st.body.line_items[0].search_from_my_products, 1);
});

test('lifecycle retires unsold and cold designs and promotes QC-passed reviews only in autopublish', () => {
  const designs = [
    row({ id: 'auto-20261001-old', live_at: '2026-10-01 00:00:00' }),
    row({ id: 'auto-20261127-new' }),
    row({ id: 'auto-20261128-rev', status: 'review', live_at: null }),
    row({ id: 'auto-20261128-bad', status: 'review', live_at: null, qc_json: '{"passed":false}' }),
  ];
  const stats = salesStats([{ product_id: 'auto-20261127-new', units: 1, revenue_paise: 89900, day: '2026-11-30' }], NOW);
  const off = lifecycle(designs, stats, NOW, {});
  assert.deepEqual(off.retire.map((r) => r.id), ['auto-20261001-old']);
  assert.deepEqual(off.promote, []);
  assert.deepEqual(lifecycle(designs, stats, NOW, { autopublish: true }).promote, ['auto-20261128-rev']);
});

test('popularity: purchases outweigh clicks, recent beats old, zero scores are hidden', () => {
  const clicks = [{ product_id: 'a', day: '2026-11-30', clicks: 30 }, { product_id: 'b', day: '2026-11-30', clicks: 5 }, { product_id: 'c', day: '2026-11-01', clicks: 10 }];
  const stats = salesStats([{ product_id: 'b', units: 1, revenue_paise: 89900, day: '2026-11-29' }], NOW);
  assert.deepEqual(popularity(clicks, stats, NOW), ['b', 'a', 'c']);
  assert.deepEqual(popularity([], {}, NOW), []);
});

test('lifecycle never makes a design live when no blank can carry it', () => {
  const d = [row({ id: 'auto-20261128-rev', status: 'review', live_at: null, product_type: 'tote' })];
  assert.deepEqual(lifecycle(d, {}, NOW, { autopublish: true, blanks: BLANKS }).promote, []);
  /* an apparel design goes live when another apparel blank is proven: it is sold on that blank */
  const h = [row({ id: 'auto-20261128-hd', status: 'review', live_at: null, product_type: 'hoodie' })];
  assert.deepEqual(lifecycle(h, {}, NOW, { autopublish: true, blanks: BLANKS }).promote, ['auto-20261128-hd']);
  assert.deepEqual(lifecycle(h, {}, NOW, { autopublish: true, blanks: { 'oversized-tee': [], hoodie: [], tote: [] } }).promote, []);
});

test('one apparel design becomes a product on every proven apparel blank; sales roll up to the design', () => {
  const blanks = { 'oversized-tee': BLANKS['oversized-tee'], hoodie: [{ id: 'black-s', label: 'Black · S', sku: 'UOsHd-Bk-S' }], sweatshirt: [], 'classic-tee': [], tote: [] };
  const cat = mergeCatalogue({ products: [] }, [row({ id: 'auto-20261127-paanch-sitaare', status: 'live' })], blanks);
  assert.deepEqual(cat.products.map((p) => p.id), ['auto-20261127-paanch-sitaare', 'auto-20261127-paanch-sitaare--hd']);
  assert.equal(cat.products[1].variants[0].qikinkSku, 'UOsHd-Bk-S');
  assert.equal(cat.products[1].pricePaise, PRODUCT_TYPES.hoodie.pricePaise);
  assert.equal(cat.products[1].variants[0].design.link, cat.products[0].variants[0].design.link);
  const live = [row({ id: 'auto-20261001-old', status: 'live', live_at: '2026-10-01 00:00:00' })];
  const sold = { 'auto-20261001-old--hd': { units: 1, last: '2026-11-30', recentUnits: 1 } };
  assert.deepEqual(lifecycle(live, sold, NOW, { blanks }).retire, []);
  assert.equal(lifecycle(live, {}, NOW, { blanks }).retire.length, 1);
});

function fakeDb(designs, lines = []) {
  const runs = [];
  const prepare = (sql) => ({
    sql, args: [],
    bind(...a) { this.args = a; return this; },
    async all() {
      if (/FROM shop_sales_lines/.test(sql)) return { results: lines };
      if (/FROM shop_clicks/.test(sql)) return { results: [{ product_id: 'almora-after-dark-hoodie', day: '2026-11-30', clicks: 4 }] };
      if (/status = 'live'/.test(sql)) return { results: designs.filter((d) => d.status === 'live') };
      if (/IN \('live','retired'\)/.test(sql)) return { results: designs.filter((d) => d.status === 'live' || d.status === 'retired') };
      return { results: designs };
    },
  });
  return { prepare, runs, async batch(s) { runs.push(...s.map((x) => [x.sql, x.args])); return []; } };
}

test('storage glue is inert until SHOP_ENGINE_ENABLED is true', async () => {
  _test.reset();
  const env = { DB: fakeDb([row()]) };
  assert.equal(await catalogueFor(env, SHOP_CATALOGUE), SHOP_CATALOGUE);
  assert.deepEqual(await runShopEngineCron(env, SHOP_CATALOGUE), { skipped: 'engine_off' });
});

test('cron retires unsold designs; shipped orders and clicks are recorded', async () => {
  _test.reset();
  const env = { SHOP_ENGINE_ENABLED: 'true', DB: fakeDb([row({ id: 'auto-20261001-old', live_at: '2026-10-01 00:00:00' })]) };
  const r = await runShopEngineCron(env, SHOP_CATALOGUE, NOW, BLANKS);
  assert.equal(r.retired, 1);
  assert.ok(await recordShippedOrder(env, { orderId: 'RWS-X', lines: [{ id: 'a', qty: 1, linePaise: 100 }] }, NOW));
  assert.match(env.DB.runs.at(-1)[0], /INSERT OR IGNORE INTO shop_sales_lines/);
  assert.deepEqual(await popularFor(env, NOW), ['almora-after-dark-hoodie']);
});

test('click counter: only real product ids, speed bump respected, always 204', async () => {
  _test.reset();
  const writes = [];
  const db = fakeDb([]);
  db.prepare = ((orig) => (sql) => { const st = orig(sql); st.run = async () => { writes.push([sql, st.args]); }; return st; })(db.prepare);
  const env = { SHOP_ENGINE_ENABLED: 'true', DB: db };
  const req = (id) => new Request('https://x.test/shop/click', { method: 'POST', body: JSON.stringify({ id }) });
  const deps = { overLimit: async () => false, hash: async (s) => s, now: () => NOW };
  assert.equal((await handleShopClick(req('almora-after-dark-hoodie'), env, SHOP_CATALOGUE, deps)).status, 204);
  assert.equal((await handleShopClick(req('not-a-product'), env, SHOP_CATALOGUE, deps)).status, 204);
  assert.equal((await handleShopClick(req('almora-after-dark-hoodie'), env, SHOP_CATALOGUE, { ...deps, overLimit: async () => true })).status, 204);
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0][1], ['almora-after-dark-hoodie', '2026-12-01']);
});

test('art bridge needs a fresh one-time nonce from the private bucket, then uses the AI binding once', async () => {
  const { handleShopArt } = await import('../worker/lib/shop-engine.js');
  const store = new Map([['shop-engine/nonce/' + 'a'.repeat(64), { uploaded: new Date() }]]);
  const env = {
    RECORDS: { get: async (k) => store.get(k) || null, delete: async (k) => { store.delete(k); } },
    AI: { run: async () => ({ image: 'QUJD' }) },
  };
  const req = (nonce) => new Request('https://x.test/shop/engine/art', { method: 'POST', body: JSON.stringify({ nonce, prompt: 'a mountain emblem on black background', seed: 1 }) });
  assert.equal((await handleShopArt(req('b'.repeat(64)), env)).status, 403);
  const ok = await handleShopArt(req('a'.repeat(64)), env);
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).image, 'QUJD');
  assert.equal((await handleShopArt(req('a'.repeat(64)), env)).status, 403); // single use
});

test('a design with mug and poster files is also sold as a mug and a framed poster, printing its own files', () => {
  const blanks = { 'oversized-tee': BLANKS['oversized-tee'], mug: [{ id: 'black-11-oz', label: 'Black · 11 oz', sku: 'UBCM-Bk-11 OZ', printTypeId: '23' }],
    'framed-poster': [{ id: 'black-a3-frame-poster', label: 'Black frame · A3', sku: 'UFPos-Bk-A3 Frame poster', printTypeId: '5' }] };
  const r = row({ id: 'auto-20261127-paanch-sitaare', status: 'live', extras: 'mug,poster' });
  const ids = mergeCatalogue({ products: [] }, [r], blanks).products.map((p) => p.id);
  assert.deepEqual(ids, ['auto-20261127-paanch-sitaare', 'auto-20261127-paanch-sitaare--mg', 'auto-20261127-paanch-sitaare--fp']);
  const mug = productFromDesign(r, blanks, { type: 'mug' });
  assert.match(mug.variants[0].design.link, /\/mug\.png$/); assert.match(mug.image, /mug-mockup\.jpg$/);
  assert.equal(mug.variants[0].design.placement, 'front'); assert.equal(mug.variants[0].design.printTypeId, '23');
  assert.equal(mug.pricePaise, PRODUCT_TYPES.mug.pricePaise);
  /* no extras files yet -> no mug product */
  assert.equal(productFromDesign(row({ status: 'live' }), blanks, { type: 'mug' }), null);
});

test('art bridge: allowlisted models and RoamWise-hosted style refs only (cloud art engine, 30 Nov 2026)', async () => {
  const { handleShopArt, ART_MODELS } = await import('../worker/lib/shop-engine.js');
  const n = (c) => c.repeat(64);
  const store = new Map(['a', 'b', 'c', 'd'].map((c) => ['shop-engine/nonce/' + n(c), { uploaded: new Date() }]));
  const calls = [];
  const env = {
    RECORDS: { get: async (k) => store.get(k) || null, delete: async (k) => { store.delete(k); } },
    AI: { run: async (m, a) => { calls.push([m, a]); return { image: 'QUJD' }; } },
  };
  const req = (o) => new Request('https://x.test/shop/engine/art', { method: 'POST', body: JSON.stringify({ prompt: 'a Kumaoni poster on black background', seed: 2, ...o }) });
  assert.equal((await handleShopArt(req({ nonce: n('a'), model: 'dall-e' }), env)).status, 400);
  assert.equal((await handleShopArt(req({ nonce: n('a'), model: 'flux-2-dev', refs: ['https://evil.test/x.png'] }), env)).status, 400);
  const lucid = await handleShopArt(req({ nonce: n('a'), model: 'lucid-origin', width: 1024, height: 1280 }), env);
  assert.equal((await lucid.json()).model, 'lucid-origin');
  assert.equal(calls[0][0], ART_MODELS['lucid-origin']); assert.equal(calls[0][1].height, 1280);
  const realFetch = globalThis.fetch; const fetched = [];
  globalThis.fetch = async (u) => { fetched.push(u); return new Response(new Uint8Array([1, 2, 3])); };
  try {
    const dev = await handleShopArt(req({ nonce: n('b'), model: 'flux-2-dev', refs: ['/shop/engine/refs/kumaionyx-style.jpg'] }), env);
    assert.equal((await dev.json()).model, 'flux-2-dev');
  } finally { globalThis.fetch = realFetch; }
  assert.deepEqual(fetched, ['https://roamwise.co.in/shop/engine/refs/kumaionyx-style.jpg']);
  env.AI.run = async () => { throw new Error('4006: daily free allocation used'); };
  const q = await handleShopArt(req({ nonce: n('c'), model: 'flux-2-dev' }), env);
  assert.equal(q.status, 502, 'a chosen model reports its error instead of silently falling back');
  assert.match((await q.json()).error, /4006/);
});
