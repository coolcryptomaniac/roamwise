import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createFulfilment } from '../worker/lib/shop-fulfil.js';
import { MEDIA_PRODUCTS } from '../worker/lib/media-catalogue.js';
import { applyDiscount } from '../worker/lib/shop-discount.js';

test('books: manual fulfilment, publisher route link, a cover that exists, never discounted', () => {
  assert.ok(MEDIA_PRODUCTS.length >= 5);
  for (const p of MEDIA_PRODUCTS) {
    assert.equal(p.fulfilment, 'manual'); assert.match(p.route, /^https:\/\/store\.pothi\.com\/book\//);
    assert.ok(fs.existsSync(new URL('..' + p.image.replace('https://roamwise.co.in', ''), import.meta.url)), p.image);
    assert.ok(Number.isInteger(p.pricePaise) && p.pricePaise >= 10000); assert.equal(p.maxDiscount, undefined);
  }
  const yuga = MEDIA_PRODUCTS.find((p) => p.id === 'book-yuga-the-silicon-age');
  const r = applyDiscount({ lines: [{ id: yuga.id, linePaise: yuga.pricePaise }], subtotalPaise: yuga.pricePaise, shippingPaise: 0, totalPaise: yuga.pricePaise }, { products: MEDIA_PRODUCTS }, { pct: 0.5 });
  assert.equal(r.discountPaise, 0);
});

const ship = { line1: '12 Mall Road', city: 'Almora', state: 'Uttarakhand', pin: '263601' }, customer = { name: 'Asha Rawat', phone: '9876543210', email: 'a@example.com' };
function harness(lines) {
  const patches = [], mails = [], qk = [];
  const cat = { products: [...MEDIA_PRODUCTS, { id: 'tee', variants: [{ id: 'm', qikinkSku: 'S-Bk-M' }] }] };
  const f = createFulfilment({
    getDoc: async () => ({ qikinkEnabled: true, qikinkEnvironment: 'sandbox' }), updateDoc: async (_e, _t, _p, path, v) => { patches.push(v); }, queryEqualsString: async () => [], now: () => new Date(),
    catalogue: cat, sendMail: async (_e, m) => { mails.push(m); return { ok: true }; },
    fetchImpl: async (u, o) => { if (u.endsWith('/api/token')) return new Response(JSON.stringify({ Accesstoken: 't', expires_in: 3600 })); qk.push(JSON.parse(o.body)); return new Response(JSON.stringify({ order_id: 77 })); },
  });
  const order = { orderId: 'RWS-ABCDEFGHJK', status: 'paid', fulfilmentState: 'queued', environment: 'sandbox', lines, ship, customer, totalPaise: 99900 };
  return { f, order, patches, mails, qk };
}
const env = { QIKINK_CLIENT_ID: 'i', QIKINK_CLIENT_SECRET: 's', QIKINK_ENV: 'sandbox' };
const book = { id: 'book-yuga-the-silicon-age', variant: 'paperback', qty: 1, name: 'Yuga: The Silicon Age · Mohit Pandey', variantLabel: 'Paperback · standard', linePaise: 99900 };

test('a book-only order is routed to the founder with the publisher link and address; Qikink never sees it', async () => {
  const { f, order, patches, mails, qk } = harness([book]);
  const r = await f.fulfilOrder(env, { accessToken: 'a', projectId: 'p' }, order.orderId, order);
  assert.equal(r.state, 'manual'); assert.equal(qk.length, 0);
  assert.equal(mails.length, 1); assert.equal(mails[0].to, 'founder@roamwise.co.in');
  assert.match(mails[0].text, /store\.pothi\.com\/book\/mohit-pandey-yuga-silicon-age\//); assert.match(mails[0].text, /12 Mall Road, Almora, Uttarakhand, 263601/);
  assert.ok(patches.some((p) => p.manualRouted === true)); assert.ok(patches.some((p) => p.fulfilmentState === 'manual'));
});
