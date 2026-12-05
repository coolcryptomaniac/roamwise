import test from 'node:test';
import assert from 'node:assert/strict';
import { createFulfilment } from '../worker/lib/shop-fulfil.js';
import { qikinkTracking } from '../worker/lib/qikink-client.js';
import { stageOf } from '../worker/handlers/shop-order.js';

const env = { QIKINK_CLIENT_ID: 'i', QIKINK_CLIENT_SECRET: 's', QIKINK_ENV: 'live' };
const ctx = { accessToken: 'a', projectId: 'p' };
const base = { orderId: 'RWS-N8WPX3WAK7', status: 'paid', fulfilmentState: 'submitted', qikinkOrderId: '18478299840', totalPaise: 99000,
  fulfilmentAt: '2026-12-05T07:07:50Z', customer: { name: 'A', email: 'buyer@example.com', phone: '9876543210' },
  lines: [{ qty: 1, name: 'Guldaar Mode: On · Oversized graphic tee', variantLabel: 'Black · M' }] };

function harness(order, qikinkRow) {
  const all = [], mails = []; const patches = { get 0() { return all.filter((x) => x.path.startsWith('shopOrders/'))[0]; } };
  const f = createFulfilment({
    getDoc: async () => null, updateDoc: async (_e, _t, _p, path, v) => { all.push({ path, v }); }, now: () => new Date('2026-12-05T08:00:00Z'),
    queryEqualsString: async (_e, _t, _p, _c, field, value) => (field === 'fulfilmentState' && value === 'submitted' ? [order] : []),
    catalogue: { products: [] }, sendMail: async (_e, m) => { mails.push(m); return { ok: true }; },
    fetchImpl: async (u) => (u.endsWith('/api/token') ? new Response(JSON.stringify({ Accesstoken: 't', expires_in: 3600 })) : new Response(JSON.stringify([qikinkRow]))),
  });
  return { f, patches, mails };
}

test('Qikink "On Hold" after 20 minutes: one founder email, flagged so it is not repeated', async () => {
  const { f, patches, mails } = harness(base, { order_id: 18478299840, status: 'On Hold', total_order_value: '990' });
  const r = await f.trackSubmitted(env, ctx);
  assert.equal(r.held, 1); assert.equal(mails.length, 1);
  assert.equal(mails[0].to, 'founder@roamwise.co.in'); assert.match(mails[0].subject, /On Hold/); assert.match(mails[0].text, /wallet/);
  assert.equal(patches[0].v.holdAlerted, true); assert.equal(patches[0].v.qikinkStatus, 'On Hold');
  const again = harness({ ...base, holdAlerted: true }, { status: 'On Hold' });
  await again.f.trackSubmitted(env, ctx); assert.equal(again.mails.length, 0);
});

test('shipped with an AWB: the buyer gets tracking once; delivered stops the follow-up', async () => {
  const { f, patches, mails } = harness(base, { status: 'Shipped', shipping: { awb_number: 'AWB123', courier_name: 'Delhivery' } });
  await f.trackSubmitted(env, ctx);
  assert.equal(mails.length, 1); assert.equal(mails[0].to, 'buyer@example.com'); assert.match(mails[0].text, /AWB123/); assert.match(mails[0].text, /Delhivery/);
  assert.equal(patches[0].v.trackingEmailed, true);
  const d = harness({ ...base, trackingEmailed: true }, { status: 'Delivered' });
  await d.f.trackSubmitted(env, ctx); assert.equal(d.patches[0].v.fulfilmentState, 'delivered'); assert.equal(d.mails.length, 0);
});

test('tracking fields are found whatever Qikink names them; only https links pass', () => {
  assert.deepEqual(qikinkTracking({ status: 'In Transit', awb: '9', tracking_url: 'https://t.example/9', courier: 'X' }), { status: 'In Transit', awb: '9', courier: 'X', trackingUrl: 'https://t.example/9' });
  assert.equal(qikinkTracking({ status: 'x', tracking_link: 'javascript:alert(1)' }).trackingUrl, '');
});

test('buyer-facing stage: confirmed -> printing -> shipped -> delivered', () => {
  assert.equal(stageOf({ status: 'awaiting_payment' }), 'unpaid');
  assert.equal(stageOf({ status: 'paid', fulfilmentState: 'queued' }), 'confirmed');
  assert.equal(stageOf({ status: 'paid', fulfilmentState: 'submitted', qikinkStatus: 'On Hold' }), 'printing');
  assert.equal(stageOf({ status: 'paid', fulfilmentState: 'submitted', awb: '1' }), 'shipped');
  assert.equal(stageOf({ status: 'paid', fulfilmentState: 'delivered' }), 'delivered');
});

test('margin watch: Qikink cost per order is read back and a thin margin emails the founder once', async () => {
  const { qikinkCostRs } = await import('../worker/lib/qikink-client.js');
  const row = { status: 'Live', line_items: { 0: { price: '260', quantity: '1', designs: [{ printing_cost: '126.0000' }, { printing_cost: '126.0000' }] } } };
  assert.equal(qikinkCostRs(row), 512);
  const ok = harness({ ...base, trackingEmailed: true }, row);
  await ok.f.trackSubmitted(env, ctx);
  assert.equal(ok.patches[0].v.qikinkCostRs, 512); assert.ok(ok.patches[0].v.profitRs > 200); assert.equal(ok.mails.length, 0);
  const thin = harness({ ...base, totalPaise: 60000, trackingEmailed: true }, row);
  await thin.f.trackSubmitted(env, ctx);
  assert.equal(thin.mails.length, 1); assert.match(thin.mails[0].subject, /Thin margin/);
});
<<<<<<< HEAD

test('order sent to Qikink: founder alert (email + app push) and a buyer confirmation, once each (5 Dec 2026)', async () => {
  const alerts = [], mails = [], all = [];
  const order = { ...base, fulfilmentState: 'queued', environment: 'live', ship: { line1: 'House 1, Mall Road', city: 'Almora', pin: '263601', state: 'Uttarakhand' },
    lines: [{ id: 'p', variant: 'v', qty: 1, unitPaise: 99000, name: 'Guldaar Mode: On · Oversized graphic tee', variantLabel: 'Black · M' }] };
  const f = createFulfilment({
    getDoc: async () => ({ qikinkEnabled: true, qikinkEnvironment: 'live' }), updateDoc: async (_e, _t, _p, path, v) => { all.push({ path, v }); },
    queryEqualsString: async () => [], now: () => new Date('2026-12-05T08:00:00Z'),
    catalogue: { products: [{ id: 'p', variants: [{ id: 'v', qikinkSku: 'S-Bk-M' }] }] },
    fetchImpl: async (u) => (u.endsWith('/api/token') ? new Response(JSON.stringify({ Accesstoken: 't', expires_in: 3600 })) : new Response(JSON.stringify({ order_id: 18478299840 }))),
    alertFounder: async (_e, m, c) => { alerts.push({ m, c }); return ['email', 'push']; },
    sendMail: async (_e, m) => { mails.push(m); return { ok: true }; },
  });
  const r = await f.fulfilOrder(env, ctx, base.orderId, order);
  assert.equal(r.state, 'submitted');
  assert.equal(alerts.length, 1); assert.match(alerts[0].m.subject, /New order RWS-N8WPX3WAK7 · ₹990/); assert.equal(alerts[0].c, ctx);
  assert.ok(alerts[0].m.short.length <= 180);
  assert.equal(mails.length, 1); assert.equal(mails[0].to, 'buyer@example.com'); assert.match(mails[0].subject, /Order confirmed/);
  assert.match(mails[0].text, /My orders/); assert.match(mails[0].text, /Mohit Pandey, Founder/);
  const last = all.filter((x) => x.path === 'shopOrders/' + base.orderId).pop().v;
  assert.equal(last.newOrderAlert, 'email+push'); assert.equal(last.confirmEmailed, true);
});
=======
>>>>>>> origin/main
