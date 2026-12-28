import test from 'node:test';
import assert from 'node:assert/strict';
import { REGISTER, SEASONS, EVENTS, AI_STAFF, CADENCE_DAYS, reviewsDue, eventsAhead, cashForecast, fraudSignals, weekAhead, seasonShape } from '../worker/lib/horizon.mjs';

test('register is well formed: unique ids, known cadences, every cadence covered', () => {
  assert.equal(new Set(REGISTER.map((r) => r.id)).size, REGISTER.length);
  for (const r of REGISTER) { assert.ok(r.cadence in CADENCE_DAYS, r.id); assert.match(r.by, /^(auto:[\w-]+|review|ca|founder)$/, r.id); assert.ok(r.title && r.where, r.id); }
  for (const c of Object.keys(CADENCE_DAYS)) assert.ok(REGISTER.some((r) => r.cadence === c), 'cadence ' + c);
  assert.equal(SEASONS.length, 12);
  assert.ok(AI_STAFF.every((a) => a.alone.length && a.founder.length));
});

test('reviews come due by cadence; auto and fixed items never do', () => {
  const due = reviewsDue('2027-03-25', {}, { since: '2026-12-18', within: 0 });
  assert.ok(due.some((r) => r.id === 'ai-models' && r.overdue));
  assert.ok(!due.some((r) => r.by.startsWith('auto:') || r.cadence === 'fixed'));
  assert.ok(!reviewsDue('2027-03-20', { 'ai-models': '2027-03-01' }, { within: 0 }).some((r) => r.id === 'ai-models'));
});

test('events open their preparation window by lead time', () => {
  const k = eventsAhead('2026-12-18', 30).find((e) => e.id === 'ardh-kumbh-2027');
  assert.equal(k.phase, 'prepare now');
  assert.ok(!eventsAhead('2026-12-18', 30).some((e) => e.id === 'kumbh-2033'));
  assert.equal(eventsAhead('2027-02-01', 0).find((e) => e.id === 'ardh-kumbh-2027').phase, 'on now');
  assert.ok(EVENTS.every((e) => e.start <= e.end));
});

test('cash forecast finds the first week under the floor', () => {
  const f = cashForecast({ today: '2026-12-18', balance: 50000, monthlyCost: 30000, monthlyIn: 0, floor: 25000 });
  assert.ok(f.known); assert.equal(f.rows.length, 13);
  assert.equal(f.firstShort, '2027-01-08');
  const due = cashForecast({ today: '2026-12-18', balance: 50000, monthlyCost: 0, monthlyIn: 0, dues: [{ date: '2026-12-20', amount: 40000 }], floor: 25000 });
  assert.equal(due.firstShort, '2026-12-18');
  assert.equal(cashForecast({ today: '2026-12-18', balance: undefined }).known, false);
});

test('season shape switches to own books after 12 months', () => {
  assert.equal(seasonShape([]).source, 'starting assumptions');
  const pnls = Array.from({ length: 12 }, (_, i) => ({ month: '2027-' + String(i + 1).padStart(2, '0'), revenue: i === 4 ? 2000 : 1000 }));
  const s = seasonShape(pnls);
  assert.equal(s.source, 'RoamWise books'); assert.ok(s.idx[4] > s.idx[0]);
});

test('fraud signals: shared phone across 3 accounts, refund bursts, masked hints', () => {
  const accounts = [1, 2, 3].map((i) => ({ id: 'a' + i, phone: '+919800000001' })).concat([{ id: 'b', phone: '+919800000002' }]);
  const refunds = [1, 2, 3].map((d) => ({ email: 'cheat@x.in', at: '2026-12-1' + d + 'T00:00:00Z' }));
  const f = fraudSignals({ accounts, refunds, today: '2026-12-18' });
  assert.ok(f.some((x) => x.kind === 'shared_phone' && x.count === 3 && x.hint === 'phone ending 0001'));
  const r = f.find((x) => x.kind === 'refund_burst');
  assert.equal(r.hint, 'c***@x.in');
  assert.equal(fraudSignals({ accounts: [], refunds: [], today: '2026-12-18' }).length, 0);
});

test('week ahead always says what the season needs', () => {
  const w = weekAhead('2026-12-21', { compliance: [{ due: '2027-01-07', title: 'TDS' }], events: eventsAhead('2026-12-21', 30) });
  assert.ok(w.some((x) => /Ardh Kumbh/.test(x)));
  assert.match(w[w.length - 1], /next month: Push snow/);
});

import { cleanConfig, stageOf, mailDue, handoverText } from '../worker/lib/continuity.mjs';
const D = 86400000, T0 = Date.parse('2026-12-18T00:00:00Z');
test('continuity stages: ok, remind, warn, handover; none without stewards', () => {
  const cfg = cleanConfig({ enabled: true, quietDays: 21, graceDays: 7, stewards: [{ name: 'A B', email: 'a@x.in', role: 'executor' }, { name: '', email: 'bad' }] });
  assert.equal(cfg.stewards.length, 1);
  const st = { lastCheckIn: new Date(T0).toISOString() };
  assert.equal(stageOf(cfg, st, T0 + 5 * D).stage, 'ok');
  assert.equal(stageOf(cfg, st, T0 + 15 * D).stage, 'remind');
  assert.equal(stageOf(cfg, st, T0 + 22 * D).stage, 'warn');
  assert.equal(stageOf(cfg, st, T0 + 28 * D).stage, 'handover');
  assert.equal(stageOf({ ...cfg, stewards: [] }, st, T0 + 40 * D).stage, 'warn');
  assert.equal(stageOf({ ...cfg, enabled: false }, st, T0 + 40 * D).stage, 'off');
  assert.equal(mailDue(cfg, { ...st, lastMail: new Date(T0 + 14 * D).toISOString() }, { stage: 'remind' }, T0 + 15 * D), false);
  assert.equal(mailDue(cfg, { ...st, handedOverAt: 'x' }, { stage: 'handover' }, T0 + 30 * D), false);
  const t = handoverText({ steward: cfg.stewards[0], days: 28, facts: {} });
  assert.match(t, /safe mode/); assert.doesNotMatch(t, /\bRs\b|₹|password/i);
});

import { MILESTONES, HAZARDS, milestonesAhead, hazardsNow } from '../worker/lib/horizon.mjs';
import { fyLabel, fyMonths, cleanDecision, addDecision, yearInReview, yearLetter } from '../worker/lib/chronicle.mjs';
import { complianceItems, internPlan, DEFAULT_CONFIG, istDay } from '../worker/lib/autopilot-core.mjs';
import { signLink, verifyLink } from '../worker/lib/wallet-core.js';

test('milestones: well formed, open by lead time, drop off 30 days after the date', () => {
  assert.equal(new Set(MILESTONES.map((m) => m.id)).size, MILESTONES.length);
  for (const m of MILESTONES) { assert.match(m.on, /^\d{4}-\d{2}-\d{2}$/, m.id); assert.ok(m.lead > 0 && m.title && m.todo, m.id); }
  const now = milestonesAhead('2026-12-18', 30);
  assert.equal(now.find((m) => m.id === 'dpdp-full').phase, 'prepare now');
  assert.ok(!now.some((m) => m.id === 'y2038'), 'far deadlines stay quiet until their window');
  assert.equal(milestonesAhead('2035-02-01', 0).find((m) => m.id === 'y2038').phase, 'prepare now');
  assert.equal(milestonesAhead('2027-05-20', 0).find((m) => m.id === 'dpdp-full').phase, 'passed: confirm it is done');
  assert.ok(!milestonesAhead('2027-07-01', 0).some((m) => m.id === 'dpdp-full'));
});

test('hazard calendar by month, and the Monday list carries hazards and milestones', () => {
  assert.deepEqual(hazardsNow('2027-07-10').map((h) => h.id).sort(), ['earthquake', 'glacial-lake', 'monsoon']);
  assert.deepEqual(hazardsNow('2026-12-18').map((h) => h.id).sort(), ['earthquake', 'snow-ice']);
  for (const h of HAZARDS) assert.ok(h.months.every((m) => m >= 1 && m <= 12) && h.todo, h.id);
  const w = weekAhead('2027-07-12', { milestones: milestonesAhead('2027-07-12', 30) });
  assert.ok(w.some((x) => /Hazard this month: Cloudbursts/.test(x)));
  assert.ok(!w.some((x) => /Earthquake/.test(x)), 'the all-year hazard is not repeated every Monday');
});

test('chronicle: financial-year months, totals, letter, and safe decision notes', () => {
  assert.equal(fyLabel(2026), 'FY2026-27');
  assert.deepEqual([fyMonths(2026)[0], fyMonths(2026)[8], fyMonths(2026)[11]], ['2026-04', '2026-12', '2027-03']);
  assert.equal(cleanDecision('  <b>Keep</b>\nit\tfor   hosts '), 'b Keep /b it for hosts');
  assert.equal(addDecision([], 'short', 'x').ok, false);
  const d = addDecision([], 'Prepaid the domain for five years so it can never lapse.', '2026-12-18T10:00:00Z');
  assert.equal(d.ok, true); assert.equal(d.list[0].by, 'founder');
  const r = yearInReview({ fyStart: 2026, decisions: d.list, reviewed: { 'ai-models': '2027-01-10', pricing: '2025-01-01' },
    pnls: [{ month: '2026-12', revenue: 1000, grossProfit: 600, operating: 900, netProfit: -300, byStream: { stays: 1000 } }, { month: '2027-01', revenue: 3000, grossProfit: 2000, operating: 900, netProfit: 1100, byStream: { stays: 2500, shop: 500 } }, { month: '2025-12', revenue: 99999 }] });
  assert.equal(r.revenue, 4000); assert.equal(r.netProfit, 800); assert.equal(r.monthsClosed, 2); assert.equal(r.missingMonths.length, 10);
  assert.equal(r.best.month, '2027-01'); assert.equal(r.worst.month, '2026-12'); assert.equal(r.profitableMonths, 1);
  assert.deepEqual(r.byStream, { stays: 3500, shop: 500 }); assert.deepEqual(r.reviewedThisYear, ['ai-models']);
  const t = yearLetter(r, { milestonesNext: [{ on: '2027-05-13', title: 'Data protection law' }] });
  assert.match(t, /FY2026-27/); assert.match(t, /NET PROFIT: Rs 800/); assert.match(t, /Prepaid the domain for five years/); assert.match(t, /2027-05-13: Data protection law/);
});

test('built to last: the date logic holds through 2038 and to 2076', async () => {
  assert.equal(istDay(Date.parse('2038-01-19T03:14:08Z')), '2038-01-19', 'past the 32-bit rollover second');
  const c = complianceItems(2075, { ...DEFAULT_CONFIG.compliance, gstRegistered: true, entity: 'pvt_ltd' });
  assert.equal(new Set(c.map((i) => i.id)).size, c.length);
  assert.ok(c.every((i) => !Number.isNaN(Date.parse(i.due))) && c.some((i) => i.id === 'tdspay:2076-04-30'));
  /* 29 February 2076 exists; an offer made that week ends on a real date */
  const offer = internPlan([{ id: 'a', name: 'A', email: 'a@x.in', phone: '9', college: 'C', note: 'x'.repeat(80), status: 'applied', created_at: '2076-02-20' }], { today: '2076-02-26', cfg: { ...DEFAULT_CONFIG.interns, autoOffer: true } })[0];
  assert.equal(offer.start, '2076-02-29'); assert.equal(offer.end, '2076-04-29');
  const f = cashForecast({ today: '2075-12-20', balance: 100000, monthlyCost: 10000, monthlyIn: 10000 });
  assert.equal(f.rows.length, 13); assert.ok(f.rows[12].week.startsWith('2076-03'));
  const t0 = Date.parse('2026-12-18T00:00:00Z'), fifty = 50 * 365 * 86400000;
  const k = await signLink('secret', 'cert', 'member-1', t0 + fifty);
  assert.equal(await verifyLink('secret', 'cert', 'member-1', k, t0 + fifty - 86400000), true, 'a certificate link still verifies 50 years on');
  assert.equal(await verifyLink('secret', 'cert', 'member-2', k, t0), false);
});
