/* Partner dashboard maths (admin/affiliates/aff-core.mjs). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { summarise, estimate, pipeline, commissionText, dayList, ctr, demoRows } from '../admin/affiliates/aff-core.mjs';

const cat = JSON.parse(readFileSync(new URL('../data/partner-offers.json', import.meta.url), 'utf8'));
const row = (day, placement, kind, n, campaign = '', offer = 'videogen') => ({ day, offer, placement, kind, campaign, n });

test('summarise: totals, last 7 days, per placement and campaign, and rows outside the window are ignored', () => {
  const s = summarise([
    row('2026-12-02', 'tusk', 'view', 40), row('2026-12-02', 'tusk', 'click', 4),
    row('2026-12-01', 'inline', 'view', 60), row('2026-12-01', 'inline', 'click', 3),
    row('2026-11-20', 'spotlight', 'click', 10), row('2026-11-20', 'email', 'click', 7, 'dec-newsletter'),
    row('2026-10-01', 'tusk', 'click', 999), row('2026-12-02', 'tusk', 'click', -5), null
  ], { today: '2026-12-02', days: 30 });
  assert.deepEqual(s.totals, { views: 100, clicks: 24 });
  assert.deepEqual(s.week, { views: 100, clicks: 7 });
  assert.equal(s.byDay.length, 30);
  assert.deepEqual(s.byDay.at(-1), { key: '2026-12-02', views: 40, clicks: 4 });
  assert.deepEqual(s.byPlacement.map((r) => [r.key, r.clicks, r.ctr]), [['spotlight', 10, null], ['email', 7, null], ['tusk', 4, 10], ['inline', 3, 5]]);
  assert.deepEqual(s.byCampaign.map((r) => [r.key, r.clicks]), [['dec-newsletter', 7]]);
  assert.deepEqual(s.byOffer.map((r) => [r.key, r.views, r.clicks, r.ctr]), [['videogen', 100, 24, 7]], 'a programme\'s rate is card clicks over card views, not all clicks');
  assert.equal(s.byCampaign[0].ctr, null);
  assert.equal(s.cardCtr, 7, 'card rate uses only placements where views are counted: 7 clicks / 100 views');
  assert.equal(summarise([], { today: '2026-12-02' }).cardCtr, null);
});

test('helpers: day list, click rate, commission wording', () => {
  assert.deepEqual(dayList('2026-03-01', 3), ['2026-02-27', '2026-02-28', '2026-03-01']);
  assert.equal(ctr(1, 3), 33.3);
  assert.equal(ctr(5, 0), null);
  assert.equal(commissionText({ rate: 30, unit: 'percent', recurring: 'lifetime' }), '30% · recurring, lifetime');
  assert.equal(commissionText({ rate: 25, unit: 'usd-flat', recurring: 'one-time' }), 'US$25 · one-time');
  assert.equal(commissionText({ unit: 'varies', recurring: 'per-sale' }), 'varies · per sale');
});

test('estimate: plain arithmetic on the founder\'s assumptions', () => {
  const e = estimate({ clicks: 1000, conversionPct: 1, planValue: 2000, commissionPct: 30, months: 6 });
  assert.equal(e.customers, 10);
  assert.equal(e.firstMonth, 6000);
  assert.equal(e.steadyMonthly, 36000);
  assert.equal(e.yearTotal, 10 * 600 * (1 + 2 + 3 + 4 + 5 + 6 * 7));
  assert.deepEqual(estimate({}), { customers: 0, firstMonth: 0, steadyMonthly: 0, yearTotal: 0 });
  assert.equal(estimate({ clicks: -5, conversionPct: 'x', planValue: 100, commissionPct: 30 }).steadyMonthly, 0);
});

test('pipeline: only programmes not joined, recurring first; sample rows are plausible', () => {
  const list = pipeline(cat.offers);
  assert.ok(list.length >= 10);
  assert.ok(list.every((o) => o.status === 'apply' && !o.url));
  assert.equal(list[0].commission.recurring, '12-months');
  assert.equal(list[0].id, 'elevenlabs', 'highest recurring rate first');
  const s = summarise(demoRows('2026-12-02'), { today: '2026-12-02', days: 30 });
  assert.ok(s.totals.clicks > 0 && s.cardCtr > 0 && s.cardCtr < 20);
});
