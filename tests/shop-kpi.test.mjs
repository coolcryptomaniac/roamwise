import test from 'node:test';
import assert from 'node:assert/strict';
import { shopKpis, orderEconomics, typeKeyOf, isPaidOrder } from '../worker/lib/shop-kpi.js';
import { handleCompanyLedger } from '../worker/handlers/company-ledger.js';

const NOW = Date.parse('2026-12-07T10:00:00Z');
const tee = { orderId: 'RWS-A', status: 'paid', method: 'cashfree', environment: 'live', paidAt: '2026-12-02T08:00:00Z', fulfilmentState: 'submitted',
  lines: [{ id: 'auto-20261201-ridge', name: 'Ridge · Oversized graphic tee', variantLabel: 'Black · L', qty: 1, unitPaise: 99900, linePaise: 99900, gstRate: 0.05 }],
  subtotalPaise: 99900, shippingPaise: 0, totalPaise: 99900 };
const hoodieBilled = { orderId: 'RWS-B', status: 'paid', method: 'upi', environment: 'live', paidAt: '2026-11-20T08:00:00Z', qikinkCostRs: 1100, landedCostRs: 1296,
  lines: [{ id: 'almora-after-dark-hoodie', name: 'Almora After Dark Oversized Hoodie', variantLabel: 'Black · Size S', qty: 1, unitPaise: 239900, linePaise: 239900, gstRate: 0.05 }],
  subtotalPaise: 239900, shippingPaise: 0, totalPaise: 239900 };

test('type keys come from product names', () => {
  assert.equal(typeKeyOf('Ridge · Oversized graphic tee'), 'oversized-tee');
  assert.equal(typeKeyOf('Almora After Dark Oversized Hoodie'), 'hoodie');
  assert.equal(typeKeyOf('Black coffee mug (11 oz)'), 'mug');
  assert.equal(typeKeyOf('Something new'), null);
});

test('test, refunded and unpaid orders are not revenue', () => {
  assert.equal(isPaidOrder({ ...tee, environment: 'sandbox' }), false);
  assert.equal(isPaidOrder({ ...tee, status: 'refunded_to_wallet' }), false);
  assert.equal(isPaidOrder({ ...tee, status: 'awaiting_payment', paidAt: undefined }), false);
  assert.equal(isPaidOrder(tee), true);
});

test('order economics: estimate from the cost model, actual from the Qikink bill', () => {
  const a = orderEconomics(tee);
  assert.equal(a.revenue, 999);
  assert.equal(a.gst, 48); // 999 - 999/1.05
  assert.equal(a.fee, Math.round(999 * 0.0236));
  assert.equal(a.cost, 668);
  assert.equal(a.costSource, 'model');
  assert.equal(a.profit, 999 - 48 - a.fee - 668);
  const b = orderEconomics(hoodieBilled);
  assert.equal(b.cost, 1296);
  assert.equal(b.costSource, 'qikink');
  assert.equal(orderEconomics({ ...tee, method: 'wallet' }).fee, 0);
});

test('totals, this month and the order list', () => {
  const k = shopKpis([tee, hoodieBilled, { ...tee, orderId: 'RWS-T', environment: 'sandbox' }, { ...tee, orderId: 'RWS-R', status: 'refunded_to_wallet' }, { orderId: 'RWS-U', status: 'awaiting_payment', environment: 'live', totalPaise: 50000 }], { nowMs: NOW });
  assert.equal(k.total.orders, 2);
  assert.equal(k.total.revenue, 999 + 2399);
  assert.equal(k.thisMonth.orders, 1);
  assert.equal(k.month, '2026-12');
  assert.equal(k.refunded, 1);
  assert.equal(k.unpaid, 1);
  assert.equal(k.total.estimated, true);
  assert.deepEqual(k.orders.map((o) => o.id), ['RWS-A', 'RWS-B']);
  assert.equal(k.total.profit, k.orders.reduce((s, o) => s + o.profit, 0));
});

test('GET /admin/shop/kpis is admin-only and returns the summary', async () => {
  const req = new Request('https://x/admin/shop/kpis');
  const denied = await handleCompanyLedger(req, {}, 'admin/shop/kpis', { requireAdmin: async () => ({ error: new Response('no', { status: 403 }) }) });
  assert.equal(denied.status, 403);
  const ok = await handleCompanyLedger(req, {}, 'admin/shop/kpis', { requireAdmin: async () => ({ uid: 'u' }), nowMs: NOW, listShopOrders: async () => [tee, hoodieBilled] });
  const j = await ok.json();
  assert.equal(ok.status, 200);
  assert.equal(j.shop.total.orders, 2);
  const broken = await handleCompanyLedger(req, {}, 'admin/shop/kpis', { requireAdmin: async () => ({ uid: 'u' }), listShopOrders: async () => { throw new Error('down'); } });
  assert.equal(broken.status, 503);
});
