import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanConfig, cleanPayee, tdsFor, buildLines, runTotals, ledgerCsv, DEFAULT_CONFIG, maskPan, RAIL_MAX, railFor } from '../worker/lib/payrun-core.js';
import { emptyAccount, addEarning, reserveForRun, releaseRun, settleRun, markPaid, summary } from '../worker/lib/earnings-core.js';
import { handlePayrun, runMonthlyPayrun } from '../worker/handlers/payrun.js';

const OCT = Date.parse('2026-10-10T06:00:00Z'), DEC5 = Date.parse('2026-12-05T06:00:00Z');

function kv() {
  const m = new Map();
  return { m, async get(k, t) { const v = m.get(k); return v == null ? null : t === 'json' ? JSON.parse(v) : v; }, async put(k, v) { m.set(k, v); }, async delete(k) { m.delete(k); },
    async list({ prefix }) { return { keys: [...m.keys()].filter((k) => k.startsWith(prefix)).sort().map((name) => ({ name })), list_complete: true }; } };
}

test('switch is off by default and config is clamped', () => {
  assert.equal(DEFAULT_CONFIG.enabled, false);
  const c = cleanConfig({ enabled: true, payDay: 40, tds: { creator: { rate: 0.9 } } });
  assert.equal(c.enabled, true); assert.equal(c.payDay, 5); assert.equal(c.tds.creator.rate, 0.1);
  assert.equal(cleanConfig({}, c).enabled, true);
});

test('payee needs a valid PAN and bank or UPI', () => {
  assert.equal(cleanPayee({ holder: 'Asha Rawat', pan: 'abcde1234f', upi: 'asha@okaxis' }).ok, true);
  assert.equal(cleanPayee({ holder: 'Asha Rawat', upi: 'asha@okaxis' }).ok, false);
  assert.equal(cleanPayee({ holder: 'Asha Rawat', pan: 'ABCDE1234F', account: '123456789', account2: '123456780', ifsc: 'SBIN0001234' }).ok, false);
  assert.equal(maskPan('ABCDE1234F'), 'AB•••••34F');
});

test('TDS: nothing under the yearly threshold, then catch-up on the whole year', () => {
  const rule = { rate: 0.1, threshold: 50000 };
  assert.equal(tdsFor({ gross: 20000, yearGrossBefore: 20000, rule }), 0);
  assert.equal(tdsFor({ gross: 20000, yearGrossBefore: 40000, rule }), 6000);
  assert.equal(tdsFor({ gross: 10000, yearGrossBefore: 60000, yearTdsBefore: 6000, rule }), 1000);
  assert.equal(tdsFor({ gross: 1000, yearGrossBefore: 200000, rule }), 1000);
});

test('lines: held without details, PAN or verification; approval above the limit; hold days respected', () => {
  let a = emptyAccount('a@x.com', 'creator', 'A'); a = addEarning(a, { id: 'e-0001', amount: 6000 }, OCT).account; a = addEarning(a, { id: 'e-0002', amount: 3000 }, DEC5 - 864e5).account;
  const b = addEarning(emptyAccount('b@x.com', 'property', 'B'), { id: 'p-0001', amount: 60000 }, OCT).account;
  const c = addEarning(emptyAccount('c@x.com', 'artist', 'C'), { id: 'c-0001', amount: 200 }, OCT).account;
  const lines = buildLines({ accounts: [{ ...a, hash: 'ha' }, { ...b, hash: 'hb' }, { ...c, hash: 'hc' }], payees: { ha: { pan: 'ABCDE1234F', upi: 'a@ok', verified: true }, hb: { pan: 'ABCDE1234F', upi: 'b@ok', verified: true } }, config: DEFAULT_CONFIG, nowMs: DEC5 });
  const by = Object.fromEntries(lines.map((l) => [l.email, l]));
  assert.equal(by['a@x.com'].gross, 6000); assert.equal(by['a@x.com'].status, 'ready');
  assert.equal(by['b@x.com'].status, 'needs_approval');
  assert.deepEqual([by['c@x.com'].status, by['c@x.com'].reason], ['held', 'below_minimum']);
  const l2 = buildLines({ accounts: [{ ...a, hash: 'ha' }], payees: { ha: { pan: 'ABCDE1234F', upi: 'a@ok', verified: false } }, nowMs: DEC5 });
  assert.equal(l2[0].reason, 'details_not_verified');
  assert.equal(runTotals(lines).held, 200);
});

test('reserved entries cannot be marked paid twice; release puts them back', () => {
  let a = addEarning(emptyAccount('a@x.com', 'creator', 'A'), { id: 'e-0001', amount: 6000 }, OCT).account;
  a = reserveForRun(a, ['e-0001'], '2026-12');
  assert.equal(summary(a, DEC5).processing, 6000);
  assert.equal(markPaid(a, { ref: 'UTR12345' }, DEC5).ok, false);
  assert.equal(releaseRun(a, '2026-12').entries[0].status, 'available');
  assert.equal(settleRun(a, '2026-12', 'UTR1', DEC5).entries[0].status, 'paid');
});

test('cron does nothing while off; manual run end to end with ledger CSV', async () => {
  const env = { RW_KV: kv() }, mails = [];
  const deps = { sendMail: async (_e, m) => { mails.push(m); }, requireAdmin: async () => ({ uid: 'founder1' }), verifyIdToken: async () => ({ email: 'a@x.com', email_verified: true }) };
  const acct = addEarning(emptyAccount('a@x.com', 'creator', 'Asha'), { id: 'e-0001', amount: 6000 }, OCT).account;
  const { sha256Hex } = await import('../worker/lib/wallet-core.js');
  const h = (await sha256Hex('rw-earn:a@x.com')).slice(0, 40);
  await env.RW_KV.put('earn:' + h, JSON.stringify(acct));
  assert.deepEqual(await runMonthlyPayrun(env, DEC5, deps), { off: true });
  const req = (path, body, auth = 'Bearer x') => new Request('https://api/' + path, { method: body ? 'POST' : 'GET', headers: { authorization: auth, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  let r = await handlePayrun(req('earnings/payee', { holder: 'Asha Rawat', pan: 'ABCDE1234F', upi: 'asha@okaxis' }), env, 'earnings/payee', DEC5, deps);
  assert.equal(r.status, 200); assert.match(mails.at(-1).subject, /New payout details/);
  r = await handlePayrun(req('admin/payrun/run', {}), env, 'admin/payrun/run', DEC5, deps); assert.equal(r.status, 409);
  await handlePayrun(req('admin/payrun/config', { enabled: true }), env, 'admin/payrun/config', DEC5, deps);
  await runMonthlyPayrun(env, DEC5, deps);
  let run = JSON.parse(env.RW_KV.m.get('payrun:2026-12'));
  assert.deepEqual([run.lines[0].status, run.lines[0].reason], ['held', 'details_not_verified']);
  assert.equal(JSON.parse(env.RW_KV.m.get('earn:' + h)).entries[0].status, 'available');
  await handlePayrun(req('admin/payrun/verify-payee', { email: 'a@x.com' }), env, 'admin/payrun/verify-payee', DEC5, deps);
  r = await handlePayrun(req('admin/payrun/mark', { month: '2026-12', email: 'a@x.com', utr: 'UTR123456' }), env, 'admin/payrun/mark', DEC5, deps);
  assert.equal(r.status, 409); // held lines are never paid; they roll over to next month
  const JAN5 = Date.parse('2027-01-05T06:00:00Z');
  await runMonthlyPayrun(env, JAN5, deps);
  run = JSON.parse(env.RW_KV.m.get('payrun:2027-01'));
  assert.equal(run.lines[0].status, 'manual');
  assert.match(mails.at(-1).subject, /Pay 1 creator/);
  r = await handlePayrun(req('admin/payrun/mark', { month: '2027-01', email: 'a@x.com', utr: 'UTR123456' }), env, 'admin/payrun/mark', JAN5, deps);
  assert.equal(r.status, 200);
  assert.equal(JSON.parse(env.RW_KV.m.get('earn:' + h)).entries[0].ref, 'UTR123456');
  assert.match(mails.at(-1).subject, /RoamWise payment Rs 6,000/);
  const csv = await (await handlePayrun(req('admin/payrun/export?month=2027-01'), env, 'admin/payrun/export', JAN5, deps)).text();
  assert.match(csv, /ABCDE1234F,6000,0,,6000,paid/);
  const payee = JSON.parse(env.RW_KV.m.get('earnpayee:' + h));
  assert.deepEqual(payee.fy['2026'], { gross: 6000, tds: 0 });
});

test('automatic limit: up to Rs 50,000 per person goes by itself, more waits; the month has a total cap; the rail fits the amount', () => {
  assert.equal(DEFAULT_CONFIG.enabled, false, 'nothing is paid until the founder switches it on');
  assert.equal(DEFAULT_CONFIG.approvalAbove, 50000); assert.equal(DEFAULT_CONFIG.autoRunCap, 200000);
  const acct = (n, amount) => ({ ...addEarning(emptyAccount(n + '@x.com', 'property', n), { id: 'p-0009', amount }, OCT).account, hash: 'h' + n });
  const payee = (extra) => ({ pan: 'ABCDE1234F', verified: true, ...extra });
  const lines = buildLines({ accounts: [acct('a', 50000), acct('b', 50001), acct('c', 120000)], payees: { ha: payee({ upi: 'a@ok' }), hb: payee({ upi: 'b@ok' }), hc: payee({ account: '123456789012', ifsc: 'SBIN0001234' }) }, nowMs: DEC5 });
  const by = Object.fromEntries(lines.map((l) => [l.email, [l.status, l.reason]]));
  assert.deepEqual(by['a@x.com'], ['ready', '']);
  assert.deepEqual(by['b@x.com'], ['needs_approval', 'above_auto_limit']);
  assert.deepEqual(by['c@x.com'], ['needs_approval', 'above_auto_limit']);
  /* month cap: five people at Rs 50,000 each; only four fit under Rs 2,00,000 */
  const five = 'defgh'.split('').map((n) => acct(n, 50000)), ps = Object.fromEntries(five.map((a) => [a.hash, payee({ upi: 'x@ok' })]));
  const capped = buildLines({ accounts: five, payees: ps, nowMs: DEC5 });
  assert.equal(capped.filter((l) => l.status === 'ready').length, 4);
  assert.deepEqual(capped.filter((l) => l.status !== 'ready').map((l) => l.reason), ['above_month_cap']);
  assert.ok(capped.filter((l) => l.status === 'ready').reduce((t, l) => t + l.net, 0) <= DEFAULT_CONFIG.autoRunCap);
  /* a higher personal limit never lets a UPI-only payee past the UPI ceiling */
  const big = buildLines({ accounts: [acct('u', 150000)], payees: { hu: payee({ upi: 'u@ok' }) }, config: { ...DEFAULT_CONFIG, approvalAbove: 500000, autoRunCap: 1000000 }, nowMs: DEC5 });
  assert.deepEqual([big[0].status, big[0].reason], ['needs_approval', 'above_upi_limit']);
  assert.equal(railFor({ upi: 'a@ok' }, 5000), 'upi');
  assert.equal(railFor({ upi: 'a@ok', account: '1', ifsc: 'X' }, RAIL_MAX.upi + 1), 'imps');
  assert.equal(railFor({ account: '1', ifsc: 'X' }, RAIL_MAX.imps), 'imps'); assert.equal(railFor({ account: '1', ifsc: 'X' }, RAIL_MAX.imps + 1), 'neft');
  assert.equal(cleanConfig({ autoRunCap: 75000.4 }).autoRunCap, 75000); assert.equal(cleanConfig({ autoRunCap: -5 }).autoRunCap, 200000);
});

test('payout preflight is read-only, separates held gross and approval net, and excludes shop wallet credit', async () => {
  const env = { RW_KV: kv() };
  for (const [hash, amount, payee] of [
    ['ha', 6000, { pan: 'ABCDE1234F', upi: 'aa@okaxis', verified: true }],
    ['hb', 60000, { pan: 'ABCDE1234F', upi: 'bb@okaxis', verified: true }],
    ['hc', 200, null],
  ]) {
    let a = emptyAccount(hash + '@x.com', 'creator', hash);
    for (let i = 0, remaining = amount; remaining > 0; i++) {
      const value = Math.min(10000, remaining);
      a = addEarning(a, { id: 'test-' + hash + '-' + i, amount: value }, Date.UTC(2026, 9 - i, 10)).account;
      remaining -= value;
    }
    await env.RW_KV.put('earn:' + hash, JSON.stringify(a));
    if (payee) await env.RW_KV.put('earnpayee:' + hash, JSON.stringify(payee));
  }
  await env.RW_KV.put('wallet:unused', JSON.stringify({ cash: 2000 }));
  const before = [...env.RW_KV.m];
  let sent = 0;
  const req = new Request('https://api/admin/payrun/preview', { method: 'POST', body: '{}' });
  const deps = { requireAdmin: async () => ({ uid: 'root' }), fetch: async () => { sent++; throw Error('must not call provider'); }, sendMail: async () => { sent++; } };
  const result = await (await handlePayrun(req, env, 'admin/payrun/preview', DEC5, deps)).json();
  assert.deepEqual(result.review, {
    eligible: { people: 1, net: 6000 }, approval: { people: 1, net: 54000 }, held: { people: 1, gross: 200 },
    reasons: { above_auto_limit: 1, below_minimum: 1 }, switchEnabled: false, mode: 'auto', providerConfigured: false, existingRun: false, readOnly: true
  });
  assert.deepEqual([...env.RW_KV.m], before);
  assert.equal(sent, 0);
  await env.RW_KV.put('payrun:2026-12', JSON.stringify({ month: '2026-12', lines: [] }));
  const again = await (await handlePayrun(new Request('https://api/admin/payrun/preview', { method: 'POST', body: '{}' }), env, 'admin/payrun/preview', DEC5, deps)).json();
  assert.equal(again.review.existingRun, true);
});
