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

test('back print only: the chest badge is no longer printed, one Qikink design per line (5 Dec 2026)', async () => {
  const { buildQikinkOrder } = await import('../worker/lib/qikink-core.js');
  const r = row('auto-20261130-jaagar', 'curated:founder-art', { placement: 'back', extras: 'pocket' });
  const p = productFromDesign(r, blanks, { curatedOnly: true });
  const d = p.variants[0].design;
  assert.equal(d.placement, 'back');
  assert.match(d.link, /\/print\.png$/); assert.match(d.mockup, /\/back\.jpg$/);
  assert.equal(d.pocket, undefined, 'a legacy row still flagged "pocket" gets no second (front) print');
  assert.match(p.image, /\/mockup\.jpg$/);
  const order = { orderId: 'RWS-ABCDEFGHJK', totalPaise: 89900, customer: { name: 'A B', email: 'a@b.in', phone: '9999999999' },
    ship: { line1: 'House 1, Mall Road', city: 'Almora', pin: '263601', state: 'Uttarakhand' },
    lines: [{ id: p.id, variant: 'm', qty: 1, unitPaise: 89900 }] };
  const built = buildQikinkOrder(order, () => ({ sku: 'UOsMRnHs-Bk-M', design: d }));
  assert.ok(built.body, JSON.stringify(built));
  const ds = built.body.line_items[0].designs;
  assert.deepEqual(ds.map((x) => x.placement_sku), ['bk'], 'one side only: Qikink bills each side as a separate print');
  assert.ok(ds.every((x) => x.design_code.length <= 20));
  assert.ok(ds[0].width_inches * ds[0].height_inches <= 224, 'within Qikink DTG max 14x16');
  // rows without the pocket flag keep the old single front print
  const old = productFromDesign(row('auto-20261130-rave-to-hell', 'curated:founder-art'), blanks, { curatedOnly: true });
  assert.equal(old.variants[0].design.pocket, undefined);
  assert.equal(old.variants[0].design.placement, 'front');
});

test('every curated tee design marks its badge box (blanked from the back art) and the back-view blank exists', () => {
  const cfg = JSON.parse(readFileSync(new URL('../shop/curated-src/designs.json', import.meta.url), 'utf8'));
  for (const d of cfg.designs) {
    if (d.type && d.type !== 'oversized-tee') { assert.ok(!(d.products || []).some((t) => /tee|hoodie|sweatshirt/.test(t)), d.id + ': wall art only'); continue; }
    assert.ok(Array.isArray(d.pocket) && d.pocket.length === 4 && d.pocket[0] < d.pocket[2] && d.pocket[1] < d.pocket[3], d.id);
    assert.doesNotMatch(d.tagline, /front print/i, d.id + ': the big art is now on the back');
  }
  assert.ok(existsSync(new URL('../shop/curated-src/_blank/tee-black-back.png', import.meta.url)));
  const blanksCfg = JSON.parse(readFileSync(new URL('../shop/curated-src/blanks.json', import.meta.url), 'utf8'));
  for (const [t, b] of Object.entries(blanksCfg)) if (b && b.file) assert.ok(existsSync(new URL('../shop/curated-src/_blank/' + b.file, import.meta.url)), t + ' blank photo');
});

test('curated designs sell on other products only where they were photographed on that product (30 Nov 2026)', () => {
  const b = (sku) => [{ id: 'black-m', label: 'Black · M', sku }];
  const blanks = { 'oversized-tee': b('UOsMRnHs-Bk-M'), hoodie: b('UOsHd-Bk-M'), sweatshirt: b('USs-Bk-M'), mug: b('UBCM-Bk-11 OZ'), 'phone-case': b('UiPhGlCs-Wh-iPhone 15'), tote: b('ULargeTb-Bk-NA') };
  const base = 'https://roamwise-api.founder-f53.workers.dev/media/r2/shop/designs/auto-20261130-agni-wolf/';
  const r = { id: 'auto-20261130-agni-wolf', product_type: 'oversized-tee', title: 'Agni Wolf', tagline: 'x', collection: 'kumaon', status: 'live', source: 'curated:founder-art',
    print_url: base + 'print.png', mockup_url: base + 'mockup.jpg', placement: 'back', extras: 'pocket,mug,case,tote,ph-hd,ph-mg,ph-pc,ph-tb', print_w_in: 12, print_h_in: 14 };
  const hd = productFromDesign(r, blanks, { curatedOnly: true, type: 'hoodie' });
  assert.ok(hd, 'hoodie photographed -> listed');
  assert.equal(hd.image, base + 'mockup-hd.jpg');
  assert.equal(hd.variants[0].design.pocket, undefined, 'one side only (5 Dec 2026): no chest badge on the hoodie either');
  assert.equal(productFromDesign(r, blanks, { curatedOnly: true, type: 'sweatshirt' }), null, 'no photo -> not listed');
  const mug = productFromDesign(r, blanks, { curatedOnly: true, type: 'mug' });
  assert.equal(mug.image, base + 'mockup-mg.jpg');
  assert.equal(mug.variants[0].design.link, base + 'mug.png');
  const pc = productFromDesign(r, blanks, { curatedOnly: true, type: 'phone-case' });
  assert.equal(pc.id, 'auto-20261130-agni-wolf--pc');
  assert.equal(pc.variants[0].design.link, base + 'case.png');
  const tb = productFromDesign(r, blanks, { curatedOnly: true, type: 'tote-bag' });
  assert.ok(tb, 'tote-bag uses the proven tote blank');
  assert.equal(tb.variants[0].qikinkSku, 'ULargeTb-Bk-NA');
  assert.equal(productFromDesign(r, blanks, { curatedOnly: true, type: 'cap' }), null, 'cap SKU not proven -> not sold');
  const cat = mergeCatalogue({ products: [] }, [r], blanks, { curatedOnly: true });
  assert.deepEqual(cat.products.map((p) => p.id).sort(), ['auto-20261130-agni-wolf', 'auto-20261130-agni-wolf--hd', 'auto-20261130-agni-wolf--mg', 'auto-20261130-agni-wolf--pc', 'auto-20261130-agni-wolf--tb']);
});

test('one-side printing stays in step between the Worker and curated.py (5 Dec 2026)', async () => {
  const { CHEST_BADGE } = await import('../worker/lib/shop-engine-core.js');
  const py = readFileSync(new URL('../tools/shop-engine/curated.py', import.meta.url), 'utf8');
  assert.equal(CHEST_BADGE, false);
  assert.match(py, /^CHEST_BADGE = False$/m);
});
