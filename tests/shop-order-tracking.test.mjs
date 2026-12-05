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

test('order paid: founder alert (email + app push), buyer confirmation with invoice link, results stored (5 Dec 2026)', async () => {
  const { createShopWallet } = await import('../worker/handlers/shop-wallet.js');
  const alerts = [], mails = [], patches = [];
  const w = createShopWallet({
    now: () => new Date('2026-12-05T08:00:00Z'), context: async () => ctx,
    updateDoc: async (_e, _t, _p, path, v) => { patches.push({ path, v }); }, getDoc: async () => null,
    sendMail: async (_e, m) => { mails.push(m); return { ok: true }; },
    alertFounder: async (_e, m) => { alerts.push(m); return ['email', 'push']; },
    invoiceLink: async () => 'https://roamwise-api.founder-f53.workers.dev/shop/invoice?o=x',
  });
  await w.notifyPaid({ WALLET_LINK_SECRET: 'k'.repeat(32) }, base.orderId, { ...base, method: 'cashfree', ship: { pin: '263601' } });
  assert.equal(alerts.length, 1); assert.match(alerts[0].subject, /New order RWS-N8WPX3WAK7/); assert.match(alerts[0].text, /Refund to the buyer/);
  assert.equal(mails.length, 1); assert.equal(mails[0].to, 'buyer@example.com'); assert.match(mails[0].subject, /Order confirmed/);
  assert.match(mails[0].text, /My orders/); assert.match(mails[0].text, /Your invoice: https:/); assert.match(mails[0].text, /Mohit Pandey, Founder/);
  const v = patches.pop().v; assert.equal(v.paidAlert, 'email+push'); assert.equal(v.confirmMail, 'sent');
});

test('invoice: numbered, GST worked out per line when registered, Bill of Supply otherwise; credit note references it', async () => {
  const { invoiceHtml, taxLines, fyOf, docNumber, issueShopDoc } = await import('../worker/lib/shop-invoice.js');
  assert.equal(fyOf('2026-12-05T08:00:00Z'), '2026-27'); assert.equal(fyOf('2027-03-31T10:00:00Z'), '2026-27'); assert.equal(fyOf('2027-04-01T10:00:00Z'), '2027-28');
  assert.equal(docNumber('invoice', '2026-27', 7), 'RWS-INV-202627-00007');
  const order = { orderId: 'RWS-N8WPX3WAK7', status: 'paid', method: 'cashfree', totalPaise: 99900, shippingPaise: 0, customer: { name: 'Asha', phone: '9876543210', email: 'a@b.in' },
    ship: { line1: 'House 1', city: 'Almora', state: 'Uttarakhand', pin: '263601' }, lines: [{ name: 'Tee', variantLabel: 'Black · M', qty: 1, unitPaise: 99900, linePaise: 99900, gstRate: 0.05 }] };
  const t = taxLines(order, true); assert.equal(t.lines[0].taxablePaise + t.lines[0].taxPaise, 99900); assert.equal(t.lines[0].taxablePaise, 95143);
  const reg = invoiceHtml(order, { gstRegistered: true, gstin: '05ABCDE1234F1Z5', legalName: 'RoamWise' }, { number: 'RWS-INV-202627-00001', issuedAt: '2026-12-05' });
  assert.match(reg, /Tax Invoice/); assert.match(reg, /CGST/); assert.doesNotMatch(reg, /9876543210|House 1/, 'no phone or street on the invoice');
  assert.match(invoiceHtml(order, {}, { number: 'n', issuedAt: 'd' }), /Bill of Supply/);
  const docs = new Map(), r2 = new Map();
  const deps = { now: () => new Date('2026-12-05T08:00:00Z'), getDoc: async (_e, _t, _p, path) => docs.get(path) || null,
    createDocIfAbsent: async (_e, _t, _p, col, id, v) => { const k = col + '/' + id; if (docs.has(k)) return false; docs.set(k, v); return true; },
    updateDoc: async (_e, _t, _p, path, v) => { docs.set(path, { ...(docs.get(path) || {}), ...v }); }, archive: async (_e, k, html) => { r2.set(k, html); return true; }, vault: async () => null };
  const a = await issueShopDoc({}, ctx, order.orderId, order, 'invoice', deps);
  assert.equal(a.number, 'RWS-INV-202627-00001'); assert.ok(r2.has('invoices/shop/2026-27/RWS-INV-202627-00001.html'));
  const again = await issueShopDoc({}, ctx, order.orderId, order, 'invoice', deps); assert.equal(again.number, a.number, 'never issued twice');
  const b = await issueShopDoc({}, ctx, 'RWS-ABCDEFGHJK', { ...order, orderId: 'RWS-ABCDEFGHJK' }, 'invoice', deps); assert.equal(b.number, 'RWS-INV-202627-00002');
  const cn = await issueShopDoc({}, ctx, order.orderId, { ...order, invoiceNo: a.number, status: 'refunded_to_wallet' }, 'credit', deps);
  assert.equal(cn.number, 'RWS-CN-202627-00001'); assert.match(r2.get(cn.key), /Against invoice RWS-INV-202627-00001/);
});

test('SMTP mail (Google app password): full conversation, UTF-8 subject, dot-safe body; auth failure reported', async () => {
  const { sendSmtp, buildMessage } = await import('../worker/lib/smtp.js');
  const sent = [];
  const fake = (codes) => () => {
    const enc = new TextEncoder(); let q = ['220 hi\r\n'];
    return {
      readable: { getReader: () => ({ read: async () => (q.length ? { value: enc.encode(q.shift()), done: false } : { done: true }) }) },
      writable: { getWriter: () => ({ write: async (b) => { const t = new TextDecoder().decode(b); sent.push(t); const c = codes.shift(); if (c) q.push(c + ' ok\r\n'); } }) },
      close() {},
    };
  };
  const env = { SMTP_USER: 'founder@roamwise.co.in', SMTP_PASS: 'app-pass' };
  const r = await sendSmtp(env, { to: 'a@b.in', subject: 'Order confirmed ₹990', text: 'Hi\n.dot line' }, { connect: fake(['250-x\r\n250', '334', '334', '235', '250', '250', '354', '250', '221']) });
  assert.deepEqual(r, { ok: true, provider: 'smtp' });
  assert.match(sent[0], /^EHLO/); assert.equal(sent[2], btoa('founder@roamwise.co.in') + '\r\n'); assert.match(sent[6], /^DATA/);
  assert.match(sent[7], /Subject: =\?UTF-8\?B\?/); assert.match(sent[7], /\r\n\.\r\n$/);
  const bad = await sendSmtp(env, { to: 'a@b.in', subject: 's', text: 't' }, { connect: fake(['250', '334', '334', '535']) });
  assert.equal(bad.ok, false); assert.equal(bad.reason, 'auth');
  assert.match(buildMessage({ from: 'f@x.in', to: 'a@b.in', subject: 's', text: 't', html: '<b>t</b>' }), /multipart\/alternative/);
});
