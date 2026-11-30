import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { productFromDesign, mergeCatalogue, isCurated } from '../worker/lib/shop-engine-core.js';

const blanks = { 'oversized-tee': [{ id: 'm', label: 'M', sku: 'UOsMRnHs-Bk-M' }], hoodie: [{ id: 'm', label: 'M', sku: 'UOsHd-Bk-M' }], 'classic-tee': [{ id: 'm', sku: 'MRnHs-Bk-M' }] };
const row = (id, source, extra = {}) => ({ id, product_type: 'oversized-tee', title: 'T', tagline: '', collection: 'rave', print_url: 'https://x/shop/designs/' + id + '/print.png', mockup_url: 'https://x/shop/designs/' + id + '/mockup.jpg', placement: 'front', print_w_in: 12, print_h_in: 14, status: 'live', source, extras: '', ...extra });

test('curated-only shop: auto-drawn designs and wrong-garment companions are hidden', () => {
  const ai = row('auto-20261127-paanch-sitaare', 'workers-ai:flux'), cur = row('auto-20261130-rave-to-passion', 'curated:founder-art');
  assert.ok(isCurated(cur) && !isCurated(ai));
  assert.equal(productFromDesign(ai, blanks, { curatedOnly: true }), null);
  assert.ok(productFromDesign(cur, blanks, { curatedOnly: true }));
  assert.equal(productFromDesign(cur, blanks, { curatedOnly: true, type: 'hoodie' }), null, 'no hoodie listing with a tee photo');
  const cat = mergeCatalogue({ products: [] }, [ai, cur], blanks, { curatedOnly: true });
  assert.deepEqual(cat.products.map((p) => p.id), ['auto-20261130-rave-to-passion']);
  assert.ok(productFromDesign({ ...ai, status: 'retired' }, blanks, { curatedOnly: true, includeRetired: true }), 'old orders still resolve');
  assert.ok(productFromDesign(ai, blanks, {}), 'switch off = previous behaviour');
});

test('curated designs list real source art and only founder-safe entries', () => {
  const cfg = JSON.parse(readFileSync(new URL('../shop/curated-src/designs.json', import.meta.url), 'utf8'));
  assert.ok(cfg.designs.length >= 5);
  for(const d of cfg.designs){
    assert.match(d.id, /^auto-\d{8}-[a-z0-9-]{2,40}$/);
    assert.ok(existsSync(new URL('../shop/curated-src/' + d.src, import.meta.url)), d.src);
    assert.doesNotMatch(d.title + d.tagline, /naruto|akatsuki|marvel|disney/i);
  }
  assert.ok(existsSync(new URL('../shop/curated-src/_blank/tee-black-front.png', import.meta.url)));
  assert.match(readFileSync(new URL('../worker/wrangler.toml', import.meta.url), 'utf8'), /SHOP_CURATED_ONLY = "true"/);
});

test('back print + chest-pocket badge: two Qikink designs on one line (30 Nov 2026)', async () => {
  const { buildQikinkOrder } = await import('../worker/lib/qikink-core.js');
  const r = row('auto-20261130-jaagar', 'curated:founder-art', { placement: 'back', extras: 'pocket' });
  const p = productFromDesign(r, blanks, { curatedOnly: true });
  const d = p.variants[0].design;
  assert.equal(d.placement, 'back');
  assert.match(d.link, /\/print\.png$/); assert.match(d.mockup, /\/back\.jpg$/);
  assert.match(d.pocket.link, /\/pocket\.png$/); assert.match(d.pocket.mockup, /\/front\.jpg$/);
  assert.match(p.image, /\/mockup\.jpg$/, 'listing keeps the combined back + front image');
  const order = { orderId: 'RWS-ABCDEFGHJK', totalPaise: 89900, customer: { name: 'A B', email: 'a@b.in', phone: '9999999999' },
    ship: { line1: 'House 1, Mall Road', city: 'Almora', pin: '263601', state: 'Uttarakhand' },
    lines: [{ id: p.id, variant: 'm', qty: 1, unitPaise: 89900 }] };
  const built = buildQikinkOrder(order, () => ({ sku: 'UOsMRnHs-Bk-M', design: d }));
  assert.ok(built.body, JSON.stringify(built));
  const ds = built.body.line_items[0].designs;
  assert.deepEqual(ds.map((x) => x.placement_sku), ['bk', 'fr']);
  assert.ok(ds.every((x) => x.design_code.length <= 20));
  assert.notEqual(ds[0].design_code, ds[1].design_code);
  // rows without the pocket flag keep the old single front print
  const old = productFromDesign(row('auto-20261130-rave-to-hell', 'curated:founder-art'), blanks, { curatedOnly: true });
  assert.equal(old.variants[0].design.pocket, undefined);
  assert.equal(old.variants[0].design.placement, 'front');
});

test('every curated design has a pocket badge box and the back-view blank exists', () => {
  const cfg = JSON.parse(readFileSync(new URL('../shop/curated-src/designs.json', import.meta.url), 'utf8'));
  for (const d of cfg.designs) {
    assert.ok(Array.isArray(d.pocket) && d.pocket.length === 4 && d.pocket[0] < d.pocket[2] && d.pocket[1] < d.pocket[3], d.id);
    assert.doesNotMatch(d.tagline, /front print/i, d.id + ': the big art is now on the back');
  }
  assert.ok(existsSync(new URL('../shop/curated-src/_blank/tee-black-back.png', import.meta.url)));
});
