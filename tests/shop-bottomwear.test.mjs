import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { productFromDesign, PRODUCT_TYPES, PRICING, costOf, modelCost, maxDiscountFor, EXTRAS } from '../worker/lib/shop-engine-core.js';
import { buildQikinkOrder } from '../worker/lib/qikink-core.js';

const BOTTOMS = ['joggers', 'sweatpants', 'terry-shorts'];
const cfg = JSON.parse(readFileSync(new URL('../shop/curated-src/designs.json', import.meta.url), 'utf8'));
const row = (extras) => ({ id: 'auto-20261208-pocket-pahadi', product_type: 'oversized-tee', title: 'Pahadi Roundel', tagline: '', collection: 'kumaon', status: 'live', source: 'curated:founder-art', placement: 'back',
  print_url: 'https://x/shop/designs/a/print.png?v=abc', mockup_url: 'https://x/shop/designs/a/mockup.jpg?v=abc', extras });

test('bottomwear: priced inside the everyday range, never below the profit floor, pocket print only', () => {
  for (const t of BOTTOMS) {
    const d = PRODUCT_TYPES[t];
    assert.ok(EXTRAS.includes(t) && d.extra === 'legpocket' && d.file === 'legpocket.png', t + ' carries its own small pocket file');
    assert.ok(d.printW <= 4 && d.printH <= 4, t + ' print fits a pocket');
    assert.ok(costOf(t) >= modelCost(t, d), t + ' cost is never below the model');
    assert.ok(d.pricePaise >= 20000 && d.pricePaise <= 300000, t + ' sits in the Rs 200 to 3,000 range');
    assert.ok(maxDiscountFor(t, d.pricePaise) >= PRICING.safeDiscount - 1e-9, t + ' keeps its margin at the standard discount');
  }
});

test('bottomwear is listed only on designs that name it, with a photo, and orders carry the pocket code the sandbox proved', () => {
  const blanks = { joggers: [{ id: 'black-m', label: 'Black · M', sku: 'UJog-Bk-M', printTypeId: '1', placementSku: 'lp' }], 'terry-shorts': [{ id: 'black-m', label: 'Black · M', sku: 'UTShorts-Bk-M', printTypeId: '1' }] };
  assert.equal(productFromDesign(row('pocket,ph-hd'), blanks, { type: 'joggers', curatedOnly: true }), null, 'no pocket file, no joggers');
  assert.equal(productFromDesign(row('legpocket'), blanks, { type: 'joggers', curatedOnly: true }), null, 'no photo of the joggers, no listing');
  const p = productFromDesign(row('legpocket,ph-jg,ph-ts'), blanks, { type: 'joggers', curatedOnly: true });
  assert.ok(p && /Joggers/.test(p.name)); assert.match(p.image, /mockup-jg\.jpg/);
  const d = p.variants[0].design;
  assert.match(d.link, /\/legpocket\.png/); assert.equal(d.widthIn, 3.5); assert.equal(d.placementSku, 'lp'); assert.ok(!d.pocket, 'no chest badge on trousers');
  const order = (prod, design, sku) => buildQikinkOrder({ orderId: 'RWS-ABCDEFGHJK', totalPaise: prod.pricePaise, customer: { name: 'A B', email: 'a@b.in', phone: '9999999999' },
    ship: { line1: 'House 1, Mall Road', city: 'Almora', pin: '263601', state: 'Uttarakhand' }, lines: [{ id: prod.id, variant: 'black-m', qty: 1, unitPaise: prod.pricePaise }] }, () => ({ sku, design }));
  const built = order(p, d, 'UJog-Bk-M');
  assert.deepEqual(built.body.line_items[0].designs.map((x) => [x.placement_sku, x.width_inches, x.height_inches]), [['lp', 3.5, 3.5]]);
  /* a blank proven on the ordinary front panel keeps the front code; nothing but a short lower-case code is ever passed on */
  const s = productFromDesign(row('legpocket,ph-jg,ph-ts'), blanks, { type: 'terry-shorts', curatedOnly: true });
  assert.equal(order(s, s.variants[0].design, 'UTShorts-Bk-M').body.line_items[0].designs[0].placement_sku, 'fr');
  assert.equal(order(p, { ...d, placementSku: 'LP;drop' }, 'UJog-Bk-M').body.line_items[0].designs[0].placement_sku, 'fr');
});

test('pocket designs: eight emblems sold on all three bottoms; full tee artwork is never put on a pocket', () => {
  const pockets = cfg.designs.filter((d) => /-pocket-/.test(d.id));
  assert.equal(pockets.length, 8);
  for (const d of pockets) for (const t of BOTTOMS) assert.ok(d.products.includes(t), d.id + ' lists ' + t);
  for (const d of cfg.designs) if (!/-pocket-/.test(d.id)) for (const t of BOTTOMS) assert.ok(!(d.products || []).includes(t), d.id + ' is tee artwork: too detailed for a 3.5 in pocket');
});

test('wedding and honeymoon range: six designs on their own shelf, on grown-up products only', () => {
  const wed = cfg.designs.filter((d) => d.collection === 'wedding');
  assert.equal(wed.length, 6);
  for (const d of wed) for (const t of ['kids-tee', 'girls-tee', 'kids-hoodie', 'romper']) assert.ok(!d.products.includes(t), d.id + ' is not for children');
  assert.match(readFileSync(new URL('../shop/shop.js', import.meta.url), 'utf8'), /wedding: '💍 Wedding & honeymoon'/);
});
