import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRICING, priceFor, costOf, productFromDesign, mergeCatalogue, STAFF_MAX_QTY } from '../worker/lib/shop-engine-core.js';
import { staffOf, activeStaffRecord, withoutStaff, staffOnly, isStaffProduct } from '../worker/lib/shop-staff.js';
import { createShopHandlers } from '../worker/handlers/shop-order.js';
import { SHOP_CATALOGUE } from '../worker/lib/shop-catalogue.js';
import { buildFeed } from '../worker/lib/shop-feed.js';

/* The proposed staff range (shop/STAFF-MERCH.md). */
const RANGE = ['oversized-tee', 'hoodie', 'sweatshirt', 'cap', 'mug', 'tote-bag'];
const GST = { mug: 0.18 };
const profit = (type, paise) => ((paise / 100) * (1 / (1 + (GST[type] || 0.05)) - PRICING.paymentFee)) / costOf(type) - 1;

test('staff price keeps at least 20% profit after printing, GST, courier and the payment fee, and is below the public price', () => {
  for (const t of RANGE) {
    const staff = priceFor(t, 'staff');
    assert.ok(Number.isInteger(staff) && staff > 0, t);
    assert.ok(profit(t, staff) >= PRICING.floorMargin, t + ' profit ' + profit(t, staff));
    assert.ok(staff < priceFor(t), t + ' cheaper than the shop');
  }
  assert.equal(priceFor('oversized-tee', 'staff'), 89900);
  assert.equal(priceFor('hoodie', 'staff'), 169900);
});

const BLANKS = { 'oversized-tee': [{ id: 'black-m', label: 'Black · M', sku: 'UOsMRnHs-Bk-M' }], hoodie: [{ id: 'black-m', label: 'Black · M', sku: 'UOsHd-Bk-M' }] };
const row = (o = {}) => ({
  id: 'auto-20261215-roamwise-team', product_type: 'oversized-tee', title: 'RoamWise Team', tagline: 'Team kit.', collection: 'staff',
  print_url: 'https://roamwise.co.in/media/r2/shop/designs/a/print.png', mockup_url: 'https://roamwise.co.in/media/r2/shop/designs/a/mockup.jpg',
  placement: 'back', print_w_in: 12, print_h_in: 14, status: 'live', source: 'curated:founder-art', extras: 'ph-hd', ...o,
});
const pub = row({ id: 'auto-20261215-public-art', collection: 'kumaon' });

test('staff designs are left out of the catalogue unless asked for by a team member (or for fulfilment of placed orders)', () => {
  const ids = (opts) => mergeCatalogue({ products: [] }, [row(), pub], BLANKS, { curatedOnly: true, ...opts }).products.map((p) => p.id);
  assert.deepEqual(ids({}).filter((i) => i.includes('roamwise-team')), []);
  assert.ok(ids({}).includes('auto-20261215-public-art'));
  assert.ok(ids({ staff: true }).includes('auto-20261215-roamwise-team'));
  assert.ok(ids({ staff: true }).includes('auto-20261215-roamwise-team--hd'));
  assert.ok(ids({ includeRetired: true }).includes('auto-20261215-roamwise-team'));
});

test('a staff product carries the staff price, no discount room and the per-order cap', () => {
  const p = productFromDesign(row(), BLANKS, { hot: new Set(['auto-20261215-roamwise-team']) });
  assert.equal(p.tier, 'staff');
  assert.equal(p.pricePaise, priceFor('oversized-tee', 'staff'));
  assert.equal(p.maxDiscount, 0);
  assert.equal(p.maxQty, STAFF_MAX_QTY);
  assert.equal(p.staff, true);
  assert.ok(isStaffProduct(p));
  const q = productFromDesign(pub, BLANKS);
  assert.ok(!q.staff && q.maxDiscount > 0);
});

test('only active team members (or the founder) count as staff', async () => {
  const deps = (staffDoc, adminDoc, uid = 'u1') => ({ verifyIdToken: async (t) => { if (t !== 'good') throw new Error('bad'); return { uid }; }, getStaff: async () => staffDoc, getAdmin: async () => adminDoc });
  assert.deepEqual(await staffOf('good', deps({ role: 'marketing', name: 'Priyanshu Queera' })), { uid: 'u1', role: 'marketing', firstName: 'Priyanshu' });
  assert.equal(await staffOf('good', deps({ role: 'none' })), null);
  assert.equal(await staffOf('good', deps({})), null);
  assert.equal(await staffOf('good', deps(null)), null);
  assert.equal(await staffOf('good', deps({ role: 'ops', status: 'offboarded' })), null);
  assert.equal(await staffOf('good', deps({ role: 'ops', accessActive: false })), null);
  assert.equal(await staffOf('good', deps({ role: 'ops', status: 'offboarded' }, { x: 1 })), null, 'ended access wins over an admin doc');
  assert.equal((await staffOf('good', deps(null, { x: 1 }))).role, 'founder');
  assert.equal(await staffOf('bad', deps({ role: 'ops' })), null);
  assert.equal(await staffOf('', deps({ role: 'ops' })), null);
  assert.equal(await staffOf('good', deps({ role: 'ops' }, null, '../x')), null);
  assert.ok(activeStaffRecord({ role: 'qa' }) && !activeStaffRecord({ role: 'none' }));
});

/* ---- handlers: the gate holds even if a staff product reaches the catalogue ---- */
const STAFF_P = Object.freeze({ id: 'auto-20261215-roamwise-team', name: 'RoamWise Team · Oversized graphic tee', type: 'Oversized graphic tee', description: 'Team kit.',
  image: 'https://roamwise-api.founder-f53.workers.dev/media/r2/shop/designs/auto-20261215-roamwise-team/mockup.jpg', pricePaise: 89900, maxDiscount: 0, maxQty: 3,
  fulfilment: 'qikink', auto: true, collection: 'staff', tier: 'staff', staff: true, variants: [{ id: 'black-m', label: 'Black · M', qikinkSku: 'UOsMRnHs-Bk-M' }] });
const CAT = Object.freeze({ ...SHOP_CATALOGUE, products: Object.freeze([...SHOP_CATALOGUE.products, STAFF_P]) });
const staffItem = { id: STAFF_P.id, variant: 'black-m', qty: 1 };

function harness() {
  const docs = new Map([['config/shop', { enabled: true, environment: 'sandbox', cashfreeEnabled: true, upiEnabled: true }],
    ['staff/team1', { role: 'marketing', name: 'Priyanshu Queera' }], ['staff/gone', { role: 'ops', status: 'offboarded' }], ['staff/new', { role: 'none' }]]);
  const env = { CASHFREE_APP_ID: 'app', CASHFREE_SECRET_KEY: 'x'.repeat(32), CASHFREE_ENV: 'sandbox', FIREBASE_SERVICE_ACCOUNT_JSON: '{}' };
  let n = 0;
  const h = createShopHandlers({
    catalogue: CAT, context: async () => ({ accessToken: 't', projectId: 'roamwisepro' }),
    getDoc: async (_e, _t, _p, path) => docs.get(path) ?? null,
    createDocIfAbsent: async (_e, _t, _p, col, id, v) => { docs.set(`${col}/${id}`, v); return true; },
    updateDoc: async (_e, _t, _p, path, v) => { docs.set(path, { ...docs.get(path), ...v }); },
    verifyIdToken: async (t) => ({ uid: t }),
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ payment_session_id: 's', order_id: 'x' }) }),
    popular: async () => [STAFF_P.id, 'almora-after-dark-hoodie'], heroOrders: async () => [],
    now: () => new Date('2026-12-15T10:00:00Z'), randomBytes: (len) => new Uint8Array(len).map((_, i) => (i + 1 + (n++ % 3)) * 5),
  });
  return { h, docs, env };
}
const req = (body) => new Request('https://w.test/x', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const order = (o) => ({ items: [staffItem], method: 'upi', customer: { name: 'Priyanshu Queera', phone: '9876543210', email: 'p@example.com' }, ship: { line1: '12 Mall Road', city: 'Almora', state: 'Uttarakhand', pin: '263601' }, ...o });

test('the public catalogue, feed and Popular now never show the staff range', async () => {
  const { h, env } = harness();
  const body = await (await h.handleShopCatalogue(new Request('https://w.test/shop/catalogue'), env)).json();
  assert.ok(!JSON.stringify(body).includes('roamwise-team'));
  assert.deepEqual(body.popular, ['almora-after-dark-hoodie']);
  assert.ok(!buildFeed(withoutStaff(CAT)).includes('roamwise-team'));
});

test('staff catalogue: 401 without sign-in, 403 for anyone not active staff, the range for the team', async () => {
  const { h, env } = harness();
  assert.equal((await h.handleShopStaffCatalogue(req({}), env)).status, 401);
  for (const who of ['stranger', 'gone', 'new']) {
    const r = await h.handleShopStaffCatalogue(req({ idToken: who }), env);
    assert.equal(r.status, 403, who);
    assert.ok(!(await r.text()).includes('roamwise-team'));
  }
  const r = await h.handleShopStaffCatalogue(req({ idToken: 'team1' }), env);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  const d = await r.json();
  assert.deepEqual(d.products.map((p) => p.id), [STAFF_P.id]);
  assert.doesNotMatch(JSON.stringify(d), /qikinkSku|maxDiscount/);
  assert.equal(d.staff.firstName, 'Priyanshu');
});

test('quote and order: staff items need { staff: true } from an active team member; no code lowers the staff price', async () => {
  const { h, docs, env } = harness();
  assert.equal((await h.handleShopQuote(req({ items: [staffItem], pin: '263601' }), env)).status, 422, 'unknown to the public');
  assert.equal((await h.handleShopQuote(req({ items: [staffItem], pin: '263601', staff: true, idToken: 'stranger' }), env)).status, 403);
  assert.equal((await h.handleShopOrder(req(order({ staff: true, idToken: 'gone' })), env)).status, 403);
  assert.equal((await h.handleShopOrder(req(order({})), env)).status, 422);
  const q = await (await h.handleShopQuote(req({ items: [staffItem], pin: '263601', staff: true, idToken: 'team1', code: 'ROAMWISE10' }), env)).json();
  assert.equal(q.subtotalPaise, 89900);
  assert.equal(q.discountPaise || 0, 0);
  assert.equal((await h.handleShopQuote(req({ items: [{ ...staffItem, qty: 4 }], pin: '263601', staff: true, idToken: 'team1' }), env)).status, 422, 'at most 3 each');
  const o = await (await h.handleShopOrder(req(order({ staff: true, idToken: 'team1' })), env)).json();
  assert.equal(o.totalPaise, 89900 + 9900);
  assert.equal(docs.get('shopOrders/' + o.orderId).staffUid, 'team1');
});

test('staffOnly / withoutStaff split a catalogue cleanly', () => {
  assert.deepEqual(staffOnly(CAT).products.map((p) => p.id), [STAFF_P.id]);
  assert.equal(withoutStaff(CAT).products.length, SHOP_CATALOGUE.products.length);
  assert.equal(withoutStaff(SHOP_CATALOGUE), SHOP_CATALOGUE);
});
