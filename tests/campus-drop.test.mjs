import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { webcrypto } from 'node:crypto';
import vm from 'node:vm';
import { returnBase } from '../worker/handlers/shop-order.js';
import { PRODUCT_TYPES } from '../worker/lib/shop-engine-core.js';
import { CAMPUS, applyCampus, bestDiscount, lookupCode, campusVia } from '../worker/lib/shop-discount.js';
const C = createRequire(import.meta.url)('../campus/pass-desk/campus-pass.js');
const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const P = (id, type, rupees, extra = {}) => ({ id, type, auto: true, maxDiscount: 0.33, pricePaise: rupees * 100, ...extra });
const cat = { products: [P('t1', 'Classic round-neck tee', 1149), P('t2', 'Classic round-neck tee', 1149), P('m', 'Black coffee mug (11 oz)', 649), P('h', 'Oversized hoodie', 2549), P('o', 'Oversized graphic tee', 1299), P('c', 'Black cap', 899), P('sw', 'Crewneck sweatshirt', 1699), P('pz', 'Classic round-neck tee', 1249, { auto: undefined }), P('st', 'Classic round-neck tee', 799, { staff: true, maxDiscount: 0 })] };
const cart = (...rows) => { const lines = rows.map(([id, qty]) => { const p = cat.products.find((x) => x.id === id); return { id, qty, unitPaise: p.pricePaise, linePaise: p.pricePaise * qty }; }); const s = lines.reduce((a, l) => a + l.linePaise, 0); return { lines, subtotalPaise: s, shippingPaise: 0, totalPaise: s }; };
const D = { kind: 'campus', pct: 0.15, label: 'Campus price', code: 'KGP27' };
const total = (...r) => applyCampus(cart(...r), cat, D).totalPaise / 100;

test('KGP27 fixed student prices and group tiers (every group item counts, across products)', () => {
  assert.equal(total(['t1', 1]), 799); assert.equal(total(['m', 1]), 499); assert.equal(total(['t1', 4]), 799 * 4);
  assert.equal(total(['t1', 3], ['t2', 2]), 749 * 5); assert.equal(total(['t1', 10]), 6990); assert.equal(total(['t1', 25]), 649 * 25);
  assert.equal(total(['t1', 6], ['c', 2], ['m', 2]), 699 * 6 + 649 * 2 + 449 * 2, 'ten mixed pieces: all at the 10+ price');
  assert.equal(total(['h', 25]), 1799 * 25); assert.equal(total(['o', 1]), 1099); assert.equal(total(['t1', 4], ['sw', 1]), 799 * 4 + 1699 - 254, 'other products do not count towards the group');
  assert.equal(total(['h', 1]), 2149);
  assert.equal(total(['pz', 1]), 1249 - 187, 'personalised tees keep their fee'); assert.equal(total(['st', 1]), 799, 'team range is never discounted');
});
test('kits: extra saving off the merch only, never below cost, and never on top of a group tier', () => {
  const Y = 'book-yuga-the-silicon-age-compact', saved = cat.products.length; cat.products.push({ id: Y, type: 'Book', pricePaise: 34900 });
  assert.equal(total(['t1', 1], ['m', 1], [Y, 1]), 1599); assert.equal(total(['m', 2], [Y, 1]), 1299); assert.equal(total(['t1', 1], ['c', 1]), 1449); assert.equal(total(['h', 1], ['m', 1]), 2499);
  assert.equal(total(['t1', 1], ['m', 1]), 1298, 'no book, no kit'); assert.equal(total(['t1', 2], ['c', 2]), 2898, 'two kits');
  assert.equal(total(['t1', 1], ['c', 1], ['m', 1], [Y, 1]), 799 + 749 + 499 + 349 - 99, 'one tee is used in one kit only');
  assert.equal(total(['t1', 3], ['c', 2]), 749 * 3 + 699 * 2, 'five pieces: the group price instead');
  const p = applyCampus(cart(['t1', 1], ['m', 1], [Y, 1]), cat, D); assert.equal(p.lines[2].discountPaise, 0, 'the book keeps its price'); assert.equal(p.lines.reduce((s, l) => s + l.discountPaise, 0), p.discountPaise);
  cat.products.length = saved;
});
test('the campus price is chosen over the bulk price and never stacks', () => {
  const r = bestDiscount(cart(['t1', 50]), cat, [{ qty: 50 }], [D]);
  assert.equal(r.code, 'KGP27'); assert.equal(r.totalPaise, 64900 * 50);
});
test('KGP27 ends on 31 Jan 2027 and tags the partner', async () => {
  const at = (s) => ({ now: () => new Date(s) });
  assert.equal((await lookupCode({}, 'kgp27', at('2027-01-22T10:00:00+05:30'))).kind, 'campus');
  assert.equal((await lookupCode({}, 'KGP27', at('2027-02-01T00:00:01+05:30'))).error, 'code_expired');
  assert.equal(campusVia('KGP27'), 'awaaz'); assert.equal(campusVia('ROAMWISE10'), '');
  assert.ok(CAMPUS.fixed['classic-tee'].every(([, p]) => p >= 64900), 'no tier under Rs 649');
});
test('campus designs: art on disk, on the campus shelf, no institution names', () => {
  const ds = JSON.parse(read('shop/curated-src/designs.json')).designs.filter((d) => d.collection === 'campus');
  assert.equal(ds.length, 14); // 4 campus lines + 10 fest designs (1 Jan 2027)
  const h = read('campus/index.html'); for (const [, id] of h.matchAll(/data-fest="([^"]+)--ct"/g)) { const d = ds.find((x) => x.id === id); assert.ok(d && d.products.includes('classic-tee'), id); assert.ok(h.includes('<b>' + d.title + '</b>'), d.title); }
   assert.match(read('shop/shop.js'), /campus: '/);
  for (const d of ds) { assert.ok(existsSync(new URL('../shop/curated-src/' + d.src, import.meta.url))); assert.doesNotMatch(d.title + d.tagline, /\bIIT\b|spring ?fest|awaaz/i); }
  assert.doesNotMatch(read('campus/index.html').replace(/via=awaaz/g, ''), /\bIIT\b|spring ?fest|awaaz/i);
});
test('passes: 100 unique one-use codes that fit the redeem box, CSV round trip, cards', () => {
  const b = C.batch((n) => webcrypto.getRandomValues(new Uint8Array(n)));
  assert.equal(b.length, 100); assert.equal(new Set(b.map((c) => c.code)).size, 100);
  for (const c of b) { assert.match(c.code, C.CODE_RE); assert.ok(c.code.length <= 32); }
  assert.deepEqual(C.fromCsv(C.toCsv(b)), b); assert.throws(() => C.coupon('student', 91, new Uint8Array(8)), /range/);
  const h = C.cardsHtml(b.slice(0, 2), () => '<svg></svg>'); assert.equal(h.split('class="card"').length, 3); assert.doesNotMatch(h, /SAMPLE\./);
});
test('the NMIMS desk counts only its own coupons now that a second campaign exists', () => {
  const h = read('nmims/pass-issuer/index.html');
  assert.match(h, /where\('partnership','==',U\.CAMPAIGN\)\.limit\(1\)/); assert.match(h, /if\(x\.partnership!==U\.CAMPAIGN\)return;total\+\+/);
});

const pageAt = (iso) => { const el = { hidden: false, textContent: '' }, c = { window: {}, document: { getElementById: () => el, addEventListener() {} }, Date: class extends Date { static now() { return new Date(iso).getTime(); } } }; vm.createContext(c); vm.runInContext(read('campus/campus.js'), c); return c.window.RW_SHOP_ONLY; };
test('campus page shows exactly the prices the server charges, and stops when the offer ends', () => {
  const on = pageAt('2027-01-22T10:00:00+05:30'), off = pageAt('2027-02-02T10:00:00+05:30');
  assert.equal(on.code, CAMPUS.code); assert.equal(off.code, '');
  for (const [k, tiers] of Object.entries(CAMPUS.fixed)) for (const [min, paise] of tiers) assert.equal(on.unit({ type: PRODUCT_TYPES[k].label, auto: true, pricePaise: 299900 }, min), paise, k + ' ' + min);
  assert.equal(on.unit({ type: 'Crewneck sweatshirt', auto: true, pricePaise: 169900 }, 1) / 100, total(['sw', 1]));
  assert.equal(on.unit({ type: 'Classic round-neck tee', auto: false, pricePaise: 124900 }, 1), 124900, 'personal prints show their full price');
  assert.equal(off.unit({ type: 'Classic round-neck tee', auto: true, pricePaise: 114900 }, 1), 114900);
});
test('after payment only campus orders return to the campus page', () => {
  assert.equal(returnBase({ page: 'campus' }), 'https://roamwise.co.in/campus/');
  for (const b of [{}, null, { page: 'https://evil.example/' }]) assert.equal(returnBase(b), 'https://www.roamwise.co.in/shop/');
});
test('campus page carries every element the shared shop scripts use, and the main shop does not switch to campus mode', () => {
  const h = read('campus/index.html'), ids = new Set([...h.matchAll(/id="([^"]+)"/g)].map((m) => m[1]));
  for (const id of ['grid', 'count', 'empty', 'q', 'sort', 'cats', 'cols', 'pv', 'pv-sizes', 'buy', 'buy-form', 'buy-code', 'buy-pay', 'bag-open', 'orders-open', 'dock', 'dock-go', 'req', 'req-form']) assert.ok(ids.has(id), id);
  assert.ok(h.indexOf('campus.js') < h.indexOf('/shop/shop.js')); assert.doesNotMatch(read('shop/index.html'), /campus\.js/);
});

test('no group tier sells below the real bill: Qikink price, GST, fee, 15% partner share, shared courier', () => {
  // Qikink bill in rupees with GST (blank + back print 126 + badge 126), and packed weight in grams
  const bill = { 'classic-tee': [453.6, 220], 'oversized-tee': [537.6, 280], hoodie: [1041.6, 1012], cap: [323.4, 120], mug: [182.7, 420], 'white-mug': [120.8, 420], 'womens-tee': [273, 180], 'crop-top': [262.5, 160] };
  for (const [k, tiers] of Object.entries(CAMPUS.fixed)) for (const [n, paise] of tiers) {
    const r = paise / 100, gst = /mug/.test(k) ? 0.18 : 0.05, courier = Math.ceil(n * bill[k][1] / 500) * 63.72 / n;
    const left = r / (1 + gst) - r * (0.0236 + 0.15) - bill[k][0] - courier;
    assert.ok(left > 15, `${k} at ${n}+ (Rs ${r}) leaves Rs ${left.toFixed(0)}`);
  }
});
test('campus Coins: once per buyer, 1,000 for 10+ pieces, never for other orders, taken back on refund', async () => {
  const { giveCampusCoins, CAMPUS_COINS_REF } = await import('../worker/handlers/shop-wallet.js');
  const { voidCoins, coinBalance, walletKey } = await import('../worker/lib/wallet-core.js');
  const m = new Map(), env = { RW_KV: { get: async (k, t) => (m.has(k) ? (t === 'json' ? JSON.parse(m.get(k)) : m.get(k)) : null), put: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); } } };
  const now = Date.parse('2027-01-22T10:00:00+05:30'), order = (email, qty, kind = 'campus') => ({ customer: { email, phone: '9876543210' }, lines: [{ qty }], discount: { kind } });
  assert.equal((await giveCampusCoins(env, 'RWS-1', order('a@b.in', 1), now)).coins, 300);
  assert.equal(await giveCampusCoins(env, 'RWS-2', order('A@b.in', 30), now), null, 'one gift per person');
  assert.equal((await giveCampusCoins(env, 'RWS-3', order('g@b.in', 10), now)).coins, 1000);
  assert.equal(await giveCampusCoins(env, 'RWS-4', order('c@b.in', 1, 'banner'), now), null);
  const w = JSON.parse(m.get('wallet:' + await walletKey('a@b.in')));
  assert.equal(coinBalance(w, now), 300); assert.equal(coinBalance(w, now + 366 * 864e5), 0, 'gone after a year');
  assert.equal(coinBalance(voidCoins(w, CAMPUS_COINS_REF), now), 0);
});
test('fest picks exist in the shop', () => {
  const ids = new Set(JSON.parse(read('shop/curated-src/designs.json')).designs.filter((d) => d.status !== 'hidden').map((d) => d.id.replace(/^auto-\d{8}-/, '')));
  const picks = read('campus/campus.js').match(/PICKS = \[([^\]]+)\]/)[1].match(/[a-z0-9-]{4,}/g); assert.equal(picks.length, 12); for (const k of picks) assert.ok(ids.has(k), k);
});
