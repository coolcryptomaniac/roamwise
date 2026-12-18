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
  assert.match(w[w.length - 1], /Next month: Push snow/);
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
