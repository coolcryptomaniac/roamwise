import test from 'node:test';
import assert from 'node:assert/strict';
import { handleShopPersonal, withPersonal, textOk, pngSize, isPersonal, personalProduct, visionCheck, PERSONAL_FEE_PAISE } from '../worker/lib/shop-personal.js';
import { createFulfilment } from '../worker/lib/shop-fulfil.js';
import { buildQikinkOrder } from '../worker/lib/qikink-core.js';

const r2 = () => { const m = new Map(); return { m, async get(k) { return m.has(k) ? { text: async () => (typeof m.get(k).v === 'string' ? m.get(k).v : '') } : null; }, async put(k, v, o) { m.set(k, { v, o }); } }; };
const blanks = { 'oversized-tee': [{ id: 'black-m', label: 'Black · M', sku: 'UOsMRnHs-Bk-M' }, { id: 'black-l', label: 'Black · L', sku: 'UOsMRnHs-Bk-L' }], mug: [{ id: 'black-11oz', label: 'Black · 11 oz', sku: 'UBCM-Bk-11 OZ' }] };
function png(w, h) { const b = new Uint8Array(64); b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]); const v = new DataView(b.buffer); v.setUint32(16, w); v.setUint32(20, h); return b; }
const jpg = () => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
function req(fields) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, v instanceof Uint8Array ? new Blob([v]) : v, ...(v instanceof Uint8Array ? [k + '.bin'] : []));
  return new Request('https://w/shop/personal', { method: 'POST', body: fd });
}
const good = { type: 'oversized-tee', occasion: 'birthday', title: 'HAPPY BIRTHDAY · Riya', text: 'HAPPY BIRTHDAY · Riya · 12 Dec', rights: 'yes', print: png(3600, 4200), mockup: jpg() };

test('personal design: stored in R2, answered as a sellable product at the server price; checks words, rights and print shape', async () => {
  const env = { MEDIA: r2(), RECORDS: r2() };
  const deps = { blanks: async () => blanks, now: () => new Date('2026-12-05T10:00:00Z'), randomBytes: (n) => Uint8Array.from({ length: n }, (_, i) => i * 7) };
  const res = await handleShopPersonal(req(good), env, deps);
  const j = await res.json();
  assert.equal(res.status, 200, JSON.stringify(j));
  assert.ok(isPersonal(j.product.id)); assert.match(j.product.id, /^auto-20261205-pz-/);
  assert.equal(j.product.pricePaise, 129900 + PERSONAL_FEE_PAISE); assert.equal(PERSONAL_FEE_PAISE, 10000); assert.equal(j.product.variants.length, 2);
  assert.ok([...env.MEDIA.m.keys()].some((k) => k.endsWith('/print.png'))); assert.ok(env.RECORDS.m.has('shop-personal/' + j.product.id + '.json'));
  assert.equal((await (await handleShopPersonal(req({ ...good, text: 'happy bday chutiya' }), { MEDIA: r2(), RECORDS: r2() }, deps)).json()).error, 'words');
  assert.equal((await (await handleShopPersonal(req({ ...good, rights: 'no' }), { MEDIA: r2(), RECORDS: r2() }, deps)).json()).error, 'rights');
  assert.equal((await (await handleShopPersonal(req({ ...good, print: png(3600, 1400) }), { MEDIA: r2(), RECORDS: r2() }, deps)).json()).error, 'shape');
  assert.equal((await (await handleShopPersonal(req({ ...good, type: 'stole' }), { MEDIA: r2(), RECORDS: r2() }, deps)).json()).error, 'type');
  /* the cart / order resolves it from the record; Qikink gets the buyer's print file on the front */
  const cat = await withPersonal(env, { products: [] }, [{ id: j.product.id, variant: 'black-m', qty: 1 }], blanks);
  const p = cat.products[0]; assert.equal(p.id, j.product.id);
  const d = p.variants[0].design; assert.equal(d.placement, 'front'); assert.match(d.link, /\/shop\/designs\/auto-20261205-pz-[a-z2-9]{10}\/print\.png$/); assert.equal(d.pocket, undefined);
  const built = buildQikinkOrder({ orderId: 'RWS-ABCDEFGHJK', totalPaise: 129900, customer: { name: 'A B', email: 'a@b.in', phone: '9876543210' }, ship: { line1: 'House 1, Mall Road', city: 'Almora', pin: '263601', state: 'Uttarakhand' },
    lines: [{ id: p.id, variant: 'black-m', qty: 1, unitPaise: 129900 }] }, () => ({ sku: 'UOsMRnHs-Bk-M', design: d }));
  assert.deepEqual(built.body.line_items[0].designs.map((x) => x.placement_sku), ['fr']);
  assert.ok(personalProduct(p.id, { type: 'mug', title: 'x' }, blanks).variants[0].design.link.endsWith('/mug.png'));
});

test('helpers: PNG size, blocklist (English, Hinglish, Devanagari)', () => {
  assert.deepEqual(pngSize(png(3600, 4200)), { w: 3600, h: 4200 }); assert.equal(pngSize(jpg()), null);
  assert.ok(textOk('Happy Birthday Riya! Best papa ever')); assert.ok(textOk('Shitake mushroom party'));
  assert.equal(textOk('BHENCHOD'), false); assert.equal(textOk('चूतिया'), false); assert.equal(textOk('Class of 2026'), true);
});

test('a paid order with a personalised piece waits for the founder (review), then prints', async () => {
  const docs = new Map(); const reviews = [];
  const f = createFulfilment({
    getDoc: async (_e, _t, _p, path) => (path === 'config/shop' ? { qikinkEnabled: true, qikinkEnvironment: 'live' } : docs.get(path) || null),
    updateDoc: async (_e, _t, _p, path, v) => { docs.set(path, { ...(docs.get(path) || {}), ...v }); }, queryEqualsString: async () => [], now: () => new Date('2026-12-05T10:00:00Z'),
    catalogue: { products: [] }, catalogueFor: async () => ({ products: [] }), onReview: async (_e, _c, id) => { reviews.push(id); },
    fetchImpl: async () => { throw new Error('must not reach Qikink while in review'); },
  });
  const env = { QIKINK_CLIENT_ID: 'i', QIKINK_CLIENT_SECRET: 's', QIKINK_ENV: 'live' };
  const order = { orderId: 'RWS-ABCDEFGHJK', status: 'paid', fulfilmentState: 'queued', environment: 'live', lines: [{ id: 'auto-20261205-pz-abcdefghjk', variant: 'black-m', qty: 1 }] };
  const r = await f.fulfilOrder(env, { accessToken: 'a', projectId: 'p' }, order.orderId, order);
  assert.equal(r.state, 'review'); assert.deepEqual(reviews, [order.orderId]);
  const d = docs.get('shopOrders/' + order.orderId); assert.equal(d.fulfilmentState, 'review'); assert.equal(d.reviewUntil, '2026-12-05T12:00:00.000Z');
});

test('image check: unsafe photos refused, possible celebrities / logos / characters flagged for the founder, clean ones pass', async () => {
  const say = (o) => ({ run: async () => ({ response: 'Here you go: ' + JSON.stringify(o) }) });
  const env = { AI: { run: async () => ({}) } };
  assert.deepEqual(await visionCheck(env, jpg(), say({ nudity: true, sexual: false })), { block: 'nudity' });
  assert.deepEqual(await visionCheck(env, jpg(), say({ nudity: false, famous_person: true, brand_logo: true })), { flag: 'famous_person,brand_logo' });
  assert.deepEqual(await visionCheck(env, jpg(), say({ nudity: false, famous_person: false })), {});
  assert.deepEqual(await visionCheck(env, jpg(), { run: async () => ({ response: "I can't help with that image." }) }), { flag: 'checker_refused' });
  assert.deepEqual(await visionCheck(env, jpg(), { run: async () => { throw new Error('down'); } }), {}, 'checker down: the founder review still applies');
  const deps = { blanks: async () => blanks, now: () => new Date('2026-12-05T10:00:00Z'), randomBytes: (n) => Uint8Array.from({ length: n }, (_, i) => i * 3), run: async () => ({ response: '{"sexual":true}' }) };
  const r = await handleShopPersonal(req({ ...good, check: jpg() }), { MEDIA: r2(), RECORDS: r2() }, deps);
  assert.equal(r.status, 422); assert.equal((await r.json()).error, 'image');
  const env2 = { MEDIA: r2(), RECORDS: r2() };
  const ok = await (await handleShopPersonal(req({ ...good, check: jpg() }), env2, { ...deps, run: async () => ({ response: '{"cartoon_or_movie_character":true}' }) })).json();
  assert.match(ok.notice, /refund/); const cat = await withPersonal(env2, { products: [] }, [{ id: ok.product.id }], blanks);
  assert.equal(cat.products[0].pzFlag, 'cartoon_or_movie_character');
});

test('personalised pieces keep a fat margin: >= 60% profit over the real cost even at the deepest discount (5 Dec 2026)', async () => {
  const { PRODUCT_TYPES, modelCost, COST_MODEL } = await import('../worker/lib/shop-engine-core.js');
  const { PERSONAL_TYPES, PERSONAL_MAX_DISCOUNT } = await import('../worker/lib/shop-personal.js');
  const all = Object.fromEntries(PERSONAL_TYPES.map((t) => [t, [{ id: 'black-m', label: 'Black · M', sku: 'X-Bk-M' }]]));
  for (const t of PERSONAL_TYPES) {
    const p = personalProduct('auto-20261205-pz-abcdefghjk', { type: t }, all);
    assert.ok(p, t); assert.match(String(p.pricePaise / 100), /(49|99)$/, t + ' price ends in 49 / 99');
    assert.ok(p.maxDiscount <= PERSONAL_MAX_DISCOUNT, t);
    const gst = /mug/.test(t) ? 0.18 : 0.05;
    const cost = modelCost(t, PRODUCT_TYPES[t]) - (COST_MODEL.blanks[t][3] ? Math.ceil(126 * 1.05) : 0); // front print only, no badge
    const net = p.pricePaise * (1 - p.maxDiscount) / 100 * (1 / (1 + gst) - 0.0236);
    assert.ok(net >= cost * 1.6, t + ': ' + Math.round(net) + ' vs cost ' + cost);
  }
});
