import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { parseBankAlert, evaluate, fundingOptions, runCapitalGuard, handleCapitalAdmin, capitalHoldActive, CAPITAL_KEY, FEED_KEY } from '../worker/lib/capital-guard.js';
import { runMonthlyPayrun } from '../worker/handlers/payrun.js';

const r2 = () => { const m = new Map(); return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k) } : null; }, async put(k, v) { m.set(k, v); } }; };
const kv = (o = {}) => { const m = new Map(Object.entries(o).map(([k, v]) => [k, JSON.stringify(v)])); return { async get(k, t) { if (!m.has(k)) return null; return t === 'json' ? JSON.parse(m.get(k)) : m.get(k); }, async put(k, v) { m.set(k, v); }, async list() { return { keys: [], list_complete: true }; } }; };
const ALERTS = [
  ['Dear Customer, Rs.500.00 has been debited from account **1234 to VPA x@ybl on 09-12-26. Avl bal: INR 18,432.50', 18433],
  ['The available balance in your A/c XX1234 is INR 1,52,300.00 as on 10/12/2026', 152300],
  ['Update! INR 2,000.00 credited to HDFC Bank A/c XX1234 on 10-12-26. Available Balance: Rs. 24,999.40', 24999],
  ['Your OTP is 123456. Do not share.', null],
];

test('HDFC alert parsing reads the AVAILABLE balance, never the debit/credit amount (JS and the Actions script agree)', () => {
  for (const [text, want] of ALERTS) {
    assert.equal(parseBankAlert(text)?.balance ?? null, want, text);
    const py = JSON.parse(execFileSync('python3', ['scripts/capital-sync.py', '--parse'], { input: text }).toString());
    assert.equal(py.balance, want, 'python: ' + text);
  }
  assert.equal(parseBankAlert(ALERTS[0][0]).at.slice(0, 10), '2026-12-09');
});

test('levels: floor Rs 25k, free cash after money held for others, runway, dues, stale balance', () => {
  const now = Date.parse('2026-12-10T06:00:00Z'), fresh = '2026-12-10T05:00:00Z';
  const costs = [{ name: 'Hosting', monthly: 3000 }, { name: 'AI APIs', monthly: 5000 }, { name: 'Design app', monthly: 2000, essential: false }];
  assert.equal(evaluate({}, { nowMs: now }).level, 'unknown');
  const ok = evaluate({ balance: 200000, balanceAt: fresh, costs }, { nowMs: now });
  assert.equal(ok.level, 'ok'); assert.equal(ok.monthly, 10000); assert.equal(ok.runway, 20); assert.equal(ok.hold, false);
  const held = evaluate({ balance: 60000, balanceAt: fresh, costs }, { heldForOthers: 40000, nowMs: now });
  assert.equal(held.freeCash, 20000); assert.equal(held.level, 'short'); assert.equal(held.hold, true); assert.match(held.reasons.join(' '), /held for guests/);
  const crit = evaluate({ balance: 15000, balanceAt: fresh, costs }, { nowMs: now });
  assert.equal(crit.level, 'critical'); assert.ok(crit.gap >= 15000); assert.deepEqual(crit.avoidable.map((c) => c.name), ['Design app']);
  assert.equal(evaluate({ balance: 90000, balanceAt: fresh, costs }, { dueThisMonth: 95000, nowMs: now }).level, 'critical');
  assert.equal(evaluate({ balance: 200000, balanceAt: '2026-11-01T00:00:00Z', costs }, { nowMs: now }).level, 'watch');
  assert.equal(evaluate({ balance: 200000, balanceAt: fresh, costs, autoHold: false }, { heldForOthers: 190000, nowMs: now }).hold, false);
  assert.ok(fundingOptions(0).every((o) => o.when === 0)); assert.ok(fundingOptions(500000).some((o) => o.id === 'investors'));
});

test('guard: merges the email feed, alerts once when it gets worse, holds monthly auto-payouts, never moves money', async () => {
  const env = { RECORDS: r2(), RW_KV: kv() }, sent = [];
  const deps = { alert: async (_e, m) => { sent.push(m); return ['email']; } };
  await env.RECORDS.put(FEED_KEY, JSON.stringify({ balance: 18000, at: '2026-12-10T04:00:00Z', source: 'hdfc-email' }));
  const now = Date.parse('2026-12-10T06:30:00Z'); // 12:00 IST, not 11
  const r = await runCapitalGuard(env, now, deps);
  assert.equal(r.merged, true); assert.equal(r.level, 'critical'); assert.equal(sent.length, 1);
  assert.match(sent[0].subject, /Capital CRITICAL/); assert.match(sent[0].text, /Ready loan enquiry/); assert.match(sent[0].text, /Hold is ON/);
  assert.equal(await capitalHoldActive(env), true);
  await runCapitalGuard(env, now + 3600e3, deps); assert.equal(sent.length, 1, 'no repeat within the hour');
  /* the monthly payrun keeps ready lines waiting while held */
  const run = { month: '2026-12', lines: [{ hash: 'h', email: 'c@x.in', net: 5000, status: 'ready', transferId: 't1' }], log: [] };
  const pk = kv({ 'payrun:cfg': { enabled: true, mode: 'auto', payDay: 5 }, 'payrun:2026-12': run });
  let transfers = 0;
  const out = await runMonthlyPayrun({ ...env, RW_KV: pk }, now, { fetch: async () => { transfers++; return new Response('{}'); }, sendMail: async () => ({ ok: true }) });
  assert.equal(out.hold, true); assert.equal(transfers, 0);
  assert.equal((await pk.get('payrun:2026-12', 'json')).lines[0].status, 'ready', 'line still waits for approval');
  const free = kv({ 'payrun:cfg': { enabled: true, mode: 'auto', payDay: 5 }, 'payrun:2026-12': run });
  await runMonthlyPayrun({ RW_KV: free }, now, { hold: false, sendMail: async () => ({ ok: true }) });
  assert.notEqual((await free.get('payrun:2026-12', 'json')).lines[0].status, 'ready', 'without the hold the same line moves on');
  /* recovery: a healthy balance lifts the hold */
  await env.RECORDS.put(FEED_KEY, JSON.stringify({ balance: 400000, at: '2026-12-10T08:00:00Z' }));
  await runCapitalGuard(env, now + 2 * 3600e3, deps);
  assert.equal(await capitalHoldActive(env), false);
});

test('admin API: admins only; balance by hand, costs, manual hold', async () => {
  const env = { RECORDS: r2(), RW_KV: kv() };
  const call = (body, who = async () => true) => handleCapitalAdmin(new Request('https://w/admin/capital', body ? { method: 'POST', body: JSON.stringify(body) } : {}), env, who, { alert: async () => [] });
  assert.equal((await call(null, async () => false)).status, 403);
  assert.equal((await call({ action: 'balance', balance: 'abc' })).status, 422);
  let d = await (await call({ action: 'balance', balance: '₹1,20,000' })).json(); assert.equal(d.state.balance, 120000); assert.equal(d.state.source, 'manual');
  d = await (await call({ action: 'settings', floor: 25000, costs: [{ name: 'Hosting', monthly: 3000 }, { name: '', monthly: 5 }, { name: 'Canva', monthly: 500, essential: false }] })).json();
  assert.equal(d.state.costs.length, 2); assert.equal(d.eval.monthly, 3500);
  d = await (await call({ action: 'hold', on: true })).json(); assert.equal(d.state.hold.on, true); assert.equal(d.state.hold.manual, true);
  assert.ok(JSON.parse(env.RECORDS.m.get(CAPITAL_KEY)).history.length >= 1);
});

test('personal inbox: only alerts for the RoamWise current account count; cards and other accounts are ignored', () => {
  const py = (text, l4) => JSON.parse(execFileSync('python3', ['scripts/capital-sync.py', '--parse', l4], { input: text }).toString()).balance;
  assert.equal(py('Rs.500.00 debited from account **1234 on 09-12-26. Avl bal: INR 18,432.50', '1234'), 18433);
  assert.equal(py('The available balance in your A/c XX5678 is INR 9,99,000.00', '1234'), null, 'personal account');
  assert.equal(py('Your HDFC Bank Credit Card ending 1234: available balance INR 50,000', '1234'), null, 'credit card');
});

test('running balance: weekly HDFC balance + debit/credit alerts after it, each once; a manual figure resets it; low-balance mail is critical', async () => {
  const { estimateBalance } = await import('../worker/lib/capital-guard.js');
  const ev = [
    { kind: 'txn', amount: -500, at: '2026-12-06T10:00:00Z', id: 'a' },
    { kind: 'balance', balance: 41250, at: '2026-12-07T03:00:00Z', id: 'b' },
    { kind: 'txn', amount: 12000, at: '2026-12-08T10:00:00Z', id: 'c' },
    { kind: 'txn', amount: -2, at: '2026-12-09T10:00:00Z', id: 'd' },
    { kind: 'txn', amount: -2, at: '2026-12-09T10:00:00Z', id: 'd' },
  ];
  assert.deepEqual(estimateBalance({ balance: 41250, at: '2026-12-07T03:00:00Z' }, ev), { balance: 53248, at: '2026-12-09T10:00:00Z', txns: 2 });
  const env = { RECORDS: r2(), RW_KV: kv() }, now = Date.parse('2026-12-10T06:30:00Z');
  await env.RECORDS.put(FEED_KEY, JSON.stringify({ source: 'hdfc-email', events: ev }));
  await runCapitalGuard(env, now, { alert: async () => [] });
  let s = JSON.parse(env.RECORDS.m.get(CAPITAL_KEY)); assert.equal(s.balance, 53248); assert.equal(s.txnsSinceAnchor, 2);
  /* founder types the real figure: it becomes the new starting point; older alerts no longer count */
  const call = (body) => handleCapitalAdmin(new Request('https://w/admin/capital', { method: 'POST', body: JSON.stringify(body) }), env, async () => true, { now: () => now, alert: async () => [] });
  await call({ action: 'balance', balance: 60000 });
  await runCapitalGuard(env, now + 3600e3, { alert: async () => [] });
  s = JSON.parse(env.RECORDS.m.get(CAPITAL_KEY)); assert.equal(s.balance, 60000);
  /* HDFC low-balance mail: critical at once */
  await env.RECORDS.put(FEED_KEY, JSON.stringify({ events: [...ev, { kind: 'low', balance: 23900, at: '2026-12-10T07:00:00Z', id: 'e' }] }));
  const sent = []; const r = await runCapitalGuard(env, now + 2 * 3600e3, { alert: async (_e, m) => { sent.push(m); return ['email']; } });
  assert.equal(r.level, 'critical'); assert.match(sent[0].text, /HDFC says the balance fell below/);
});

test('alert mails from HDFC (UPI debit, credit, weekly balance, low balance) are read the same way in the Actions script', () => {
  const py = (t) => JSON.parse(execFileSync('python3', ['scripts/capital-sync.py', '--parse', '8061'], { input: t }).toString()).event;
  assert.deepEqual(py('Rs.2.00 is debited from your account ending 8061 towards VPA x@axisbank on 04-12-26.'), { kind: 'txn', amount: -2 });
  assert.deepEqual(py('INR 12,000.00 credited to your account ending 8061 on 05-12-26 by NEFT'), { kind: 'txn', amount: 12000 });
  assert.deepEqual(py('The available balance in your account ending 8061 is INR 41,250.00'), { kind: 'balance', balance: 41250 });
  assert.equal(py('Your account ending 8061 balance has fallen below Rs 25,000. Available balance: INR 23,900.00').kind, 'low');
  assert.equal(py('Rs.900 debited from your account ending 1111'), null);
});

test('no cost list: runway from spending estimated out of the debit alerts (after 3 weeks of data)', async () => {
  const { burnEstimate } = await import('../worker/lib/capital-guard.js');
  const now = Date.parse('2026-12-31T00:00:00Z'), d = (n) => new Date(now - n * 864e5).toISOString();
  assert.equal(burnEstimate([{ at: d(10), amount: -5000 }], now), null, 'too little history');
  const log = [{ at: d(30), amount: -9000 }, { at: d(20), amount: 20000 }, { at: d(10), amount: -6000 }];
  assert.equal(burnEstimate(log, now), 15000);
  const ev = evaluate({ balance: 30000, balanceAt: d(0), txnLog: log }, { nowMs: now });
  assert.equal(ev.monthly, 15000); assert.equal(ev.burnEstimated, true); assert.equal(ev.runway, 2); assert.equal(ev.level, 'short');
  assert.match(ev.reasons.join(' '), /estimated from account debits/);
  assert.equal(evaluate({ balance: 30000, balanceAt: d(0), txnLog: log, costs: [{ name: 'Hosting', monthly: 3000 }] }, { nowMs: now }).monthly, 3000, 'a cost list wins');
});
