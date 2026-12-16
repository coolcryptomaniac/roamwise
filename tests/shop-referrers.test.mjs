import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanVia, referrersFrom, viaFor, isOwnOrder, referrerSale, monthReport, reportLink, handleReferrerReport, istMonthOf } from '../worker/lib/shop-referrers.js';

const REF = { slug: 'priyanshu', name: 'Test Intern', emails: ['Intern@Example.com'], phones: ['+91 98765 43210'], ratePct: 20, capRupees: 20000 };
function env(list = [REF]) {
  const r2 = new Map();
  return { r2, WALLET_LINK_SECRET: 'test-secret-test-secret', SHOP_REFERRERS: JSON.stringify(list),
    RECORDS: { get: async (k) => (r2.has(k) ? { text: async () => r2.get(k) } : null), put: async (k, v) => { r2.set(k, String(v)); } } };
}
const NOW = new Date('2026-12-20T06:00:00Z');
const order = (id, totalRupees, extra = {}) => ({ id, via: 'priyanshu', totalPaise: totalRupees * 100, shippingPaise: 5000, customer: { email: 'buyer@x.in', phone: '9000000001' }, ...extra });

test('slugs: lower case, letters/digits/hyphens, live referrers only', () => {
  assert.equal(cleanVia(' Priyanshu '), 'priyanshu');
  assert.equal(cleanVia('a'), '');
  assert.equal(cleanVia('x<script>'), '');
  const e = env([REF, { slug: 'off-one', active: false }, { slug: '!!' }]);
  assert.deepEqual(Object.keys(referrersFrom(e)), ['priyanshu']);
  assert.equal(viaFor(e, 'PRIYANSHU'), 'priyanshu');
  assert.equal(viaFor(e, 'off-one'), '');
  assert.equal(viaFor(e, 'someone'), '');
  assert.deepEqual(referrersFrom({ SHOP_REFERRERS: 'not json' }), {});
  assert.deepEqual(referrersFrom({}), {});
});

test('own orders are spotted by email or mobile', () => {
  const r = referrersFrom(env()).priyanshu;
  assert.equal(isOwnOrder(r, { email: 'intern@example.com' }), true);
  assert.equal(isOwnOrder(r, { phone: '09876543210' }), true);
  assert.equal(isOwnOrder(r, { email: 'buyer@x.in', phone: '9000000001' }), false);
});

test('a paid tagged order is recorded once, goods value only, own orders flagged', async () => {
  const e = env(), alerts = [];
  const d = { now: () => NOW, alertFounder: async (_e, a) => { alerts.push(a); } };
  assert.equal(await referrerSale(e, order('RWS-AAAAAAAAAA', 1050), d), true);
  assert.equal(await referrerSale(e, order('RWS-AAAAAAAAAA', 1050), d), false); // webhook + status poll: still once
  assert.equal(await referrerSale(e, order('RWS-BBBBBBBBBB', 550, { customer: { email: 'INTERN@example.com' } }), d), true);
  assert.equal(await referrerSale(e, order('RWS-CCCCCCCCCC', 500, { via: 'stranger' }), d), false);
  const sales = JSON.parse(e.r2.get('shop-referrers/sales.json')).sales;
  assert.deepEqual(sales.map((s) => [s.order, s.rupees, !!s.own]), [['RWS-AAAAAAAAAA', 1000, false], ['RWS-BBBBBBBBBB', 500, true]]);
  assert.equal(alerts.length, 2);
  assert.match(alerts[0].text, /\/shop\/referrers\/report\?r=priyanshu&t=/);
});

test('monthly report: refunds and own orders out, 20% of the rest, capped', () => {
  const r = referrersFrom(env()).priyanshu;
  const sales = [
    { order: 'A', via: 'priyanshu', rupees: 60000, at: '2026-12-02T10:00:00Z' },
    { order: 'B', via: 'priyanshu', rupees: 50000, at: '2026-12-03T10:00:00Z' },
    { order: 'C', via: 'priyanshu', rupees: 3000, at: '2026-12-04T10:00:00Z' },
    { order: 'D', via: 'priyanshu', rupees: 4000, at: '2026-12-05T10:00:00Z', own: true },
    { order: 'E', via: 'priyanshu', rupees: 9000, at: '2026-11-30T20:00:00Z' }, // 1 Dec 01:30 IST: December
    { order: 'F', via: 'other', rupees: 9000, at: '2026-12-05T10:00:00Z' },
  ];
  const st = { A: 'paid', B: 'paid', C: 'refunded_to_wallet', D: 'paid', E: 'paid' };
  const m = monthReport(sales, r, '2026-12', (id) => st[id]);
  assert.equal(m.rows.length, 5);
  assert.equal(m.base, 119000);
  assert.equal(m.earned, 23800);
  assert.equal(m.due, 20000);
  assert.equal(m.capped, true);
  assert.deepEqual(m.rows.filter((x) => !x.counted).map((x) => x.why), ['refunded', 'own order']);
  const small = monthReport(sales.slice(2, 3).concat([{ order: 'G', via: 'priyanshu', rupees: 1999, at: '2026-12-09T10:00:00Z' }]), r, '2026-12', () => 'paid');
  assert.equal(small.due, 999); // floor((3000 + 1999) * 20%) rounds down
});

test('report page: signed link only, shows what is due', async () => {
  const e = env();
  await referrerSale(e, order('RWS-AAAAAAAAAA', 2050), { now: () => NOW });
  const link = await reportLink(e, 'priyanshu', NOW.getTime());
  const q = link.split('?')[1];
  const call = (qs) => handleReferrerReport(new Request('https://x/shop/referrers/report?' + qs), e, { now: () => NOW, status: async () => 'paid' });
  assert.equal((await call('r=priyanshu&t=bad')).status, 403);
  assert.equal((await call(q.replace('r=priyanshu', 'r=someone'))).status, 403); // a link is for one referrer
  const ok = await call(q + '&m=2026-12');
  assert.equal(ok.status, 200);
  const html = await ok.text();
  assert.match(html, /RWS-AAAAAAAAAA/);
  assert.match(html, /Due for 2026-12: ₹400/);
  assert.equal(istMonthOf('2026-12-31T19:00:00Z'), '2027-01');
});
