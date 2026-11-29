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
