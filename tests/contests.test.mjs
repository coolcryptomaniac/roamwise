import test from 'node:test';
import assert from 'node:assert/strict';
import { prizePool, scaledContests, fullPrizeTotal, CONTESTS, checkPrizeRules, period, previousPeriod, periodEndsAt, publicName, checkEntry, checkVote, pickWinners, referralScores, MAX_PRIZE, contestById } from '../worker/lib/contests-core.mjs';
import { handleContests, runContests } from '../worker/handlers/contests.js';
import { walletKey } from '../worker/lib/wallet-core.js';

function kv() {
  const m = new Map();
  return { m, async get(k, t) { const v = m.has(k) ? m.get(k) : null; return v == null ? null : t === 'json' ? JSON.parse(v) : v; },
    async put(k, v) { m.set(k, typeof v === 'string' ? v : JSON.stringify(v)); }, async delete(k) { m.delete(k); },
    async list({ prefix }) { return { keys: [...m.keys()].filter((k) => k.startsWith(prefix)).sort().map((name) => ({ name })), list_complete: true }; } };
}
const DEC = Date.parse('2026-12-10T08:00:00Z'), JAN2 = Date.parse('2027-01-02T06:00:00Z');
const users = { a: { user_id: 'uA', email: 'asha@example.com', email_verified: true, name: 'Asha Bisht' }, b: { user_id: 'uB', email: 'b@example.com', email_verified: true },
  c: { user_id: 'uC', email: 'c@example.com', email_verified: true }, d: { user_id: 'uD', email: 'd@example.com', email_verified: true }, n: { user_id: 'uN', email: 'n@example.com', email_verified: false } };
const deps = { noCache: true, verifyIdToken: async (t) => users[t], monthMargin: async () => 50000 };
const M = (n) => async () => n;
const post = (path, who, body) => new Request('https://api.test/' + path, { method: 'POST', headers: { authorization: 'Bearer ' + who }, body: JSON.stringify(body) });

test('prize rules: coins only, every prize under Rs 10,000, month within the cap', () => {
  const r = checkPrizeRules();
  assert.equal(r.ok, true, r.problems.join(', '));
  assert.ok(r.total <= 20000);
  for (const c of CONTESTS) for (const p of c.prizes) assert.ok(p <= MAX_PRIZE && p < 10000);
  assert.equal(checkPrizeRules([{ id: 'x', prizes: [15000] }]).ok, false);
});

test('periods follow India time and roll over', () => {
  assert.equal(period(Date.parse('2026-12-31T19:00:00Z')), '2027-01', '00:30 IST on 1 Jan is January');
  assert.equal(previousPeriod('2027-01'), '2026-12');
  assert.equal(periodEndsAt('2026-12'), '2026-12-31T18:30:00.000Z');
  assert.equal(publicName('Asha Bisht', ''), 'Asha B.');
  assert.equal(publicName('', 'rahul.k@x.com'), 'Rah…');
});

test('entry and vote checks', () => {
  const it = contestById('best-itinerary');
  assert.ok(checkEntry(it, { title: 'Kumaon in 5 days', link: 'https://roamwise.co.in/trip/abc' }).entry);
  assert.match(checkEntry(it, { title: 'Kumaon in 5 days', link: 'https://evil.example/trip' }).error, /roamwise\.co\.in/);
  assert.match(checkEntry(it, { title: 'Call 98765 43210', link: 'https://roamwise.co.in/t' }).error, /phone/);
  assert.match(checkEntry(contestById('referral-race'), {}).error, /does not take entries/);
  const e = { id: 'e1', uid: 'u1', status: 'live' };
  assert.match(checkVote({ voterUid: 'u1', entry: e, myVotes: [] }).error, /own entry/);
  assert.match(checkVote({ voterUid: 'u2', entry: e, myVotes: ['e1'] }).error, /already/);
  assert.match(checkVote({ voterUid: 'u2', entry: e, myVotes: ['x', 'y', 'z'] }).error, /used your 3 votes/);
});

test('winners: minimum votes, ties to the earlier entry, one prize each, budget respected', () => {
  const c = contestById('village-story');
  const rows = [{ uid: 'a', email: 'a@x', score: 5, at: '2' }, { uid: 'b', email: 'b@x', score: 5, at: '1' }, { uid: 'c', email: 'c@x', score: 2, at: '0' }, { uid: 'd', email: 'd@x', score: 4, at: '3' }];
  const w = pickWinners(c, rows, 99999);
  assert.deepEqual(w.map((x) => x.uid), ['b', 'a', 'd']);
  assert.deepEqual(w.map((x) => x.coins), c.prizes);
  assert.deepEqual(pickWinners(c, rows, 2500).map((x) => x.uid), ['b'], 'stops when the budget runs out');
  const refs = referralScores([{ status: 'rewarded', referrer: 'R@x', decidedAt: '2026-12-05T00:00:00Z' }, { status: 'rewarded', referrer: 'r@x', decidedAt: '2026-12-09T00:00:00Z' }, { status: 'pending', referrer: 'r@x', decidedAt: '2026-12-09T00:00:00Z' }, { status: 'rewarded', referrer: 'q@x', decidedAt: '2026-11-30T10:00:00Z' }], '2026-12');
  assert.deepEqual(refs.map((r) => [r.email, r.score]), [['r@x', 2]]);
});

test('end to end: enter, vote, settle next month, coins credited once, switch off does nothing', async () => {
  const env = { RW_KV: kv(), CONTESTS_ENABLED: 'true', CONTEST_AI_CHECK: 'false' };
  const enter = await (await handleContests(post('contests/enter', 'a', { contest: 'village-story', title: 'Morning in Jageshwar', caption: 'Fog over the deodars', link: 'https://www.instagram.com/p/abc/' }), env, 'contests/enter', DEC, deps)).json();
  assert.equal(enter.ok, true);
  assert.equal((await handleContests(post('contests/enter', 'a', { contest: 'village-story', title: 'Second try', link: 'https://www.instagram.com/p/x/' }), env, 'contests/enter', DEC, deps)).status, 409);
  assert.equal((await handleContests(post('contests/enter', 'n', { contest: 'village-story', title: 'Unverified', link: 'https://www.instagram.com/p/y/' }), env, 'contests/enter', DEC, deps)).status, 403);
  assert.equal((await handleContests(post('contests/vote', 'a', { contest: 'village-story', entry: enter.id }), env, 'contests/vote', DEC, deps)).status, 422, 'no self votes');
  for (const who of ['b', 'c', 'd']) assert.equal((await handleContests(post('contests/vote', who, { contest: 'village-story', entry: enter.id }), env, 'contests/vote', DEC, deps)).status, 200);
  assert.equal((await handleContests(post('contests/vote', 'b', { contest: 'village-story', entry: enter.id }), env, 'contests/vote', DEC, deps)).status, 422, 'one vote per entry');
  const view = await (await handleContests(new Request('https://api.test/contests'), env, 'contests', DEC, deps)).json();
  const vs = view.contests.find((c) => c.id === 'village-story');
  assert.equal(vs.entries[0].votes, 3); assert.equal(vs.entries[0].name, 'Asha B.'); assert.equal(vs.entries[0].email, undefined, 'no emails in public view');

  await env.RW_KV.put('refclaim:x1', JSON.stringify({ status: 'rewarded', referrer: 'b@example.com', decidedAt: '2026-12-08T00:00:00Z' }));
  const mails = [];
  const r = await runContests(env, { nowMs: JAN2, mail: async (_e, m) => mails.push(m), margin: M(100000) });
  assert.equal(r.settled, '2026-12'); assert.equal(r.winners, 2); assert.equal(r.coins, 2000 + 3000);
  const wa = await env.RW_KV.get('wallet:' + await walletKey('asha@example.com'), 'json');
  assert.equal(wa.lots[0].amount, 2000); assert.equal(wa.lots[0].source, 'bonus');
  const wb = await env.RW_KV.get('wallet:' + await walletKey('b@example.com'), 'json');
  assert.equal(wb.lots[0].amount, 3000, 'referral race winner');
  assert.equal(mails.length, 2); assert.match(mails[0].text, /not cash/);
  assert.equal((await runContests(env, { nowMs: JAN2 + 86400000, mail: async (_e, m) => mails.push(m), margin: M(100000) })).settled, 'already');
  assert.equal(mails.length, 2, 'settles once');
  const view2 = await (await handleContests(new Request('https://api.test/contests'), env, 'contests', JAN2, deps)).json();
  assert.equal(view2.winners.period, '2026-12'); assert.equal(view2.winners.winners[0].email, undefined);

  const off = { RW_KV: kv(), CONTESTS_ENABLED: 'false' };
  assert.equal((await handleContests(post('contests/enter', 'a', { contest: 'village-story', title: 'x y z w', link: 'https://www.instagram.com/p/a/' }), off, 'contests/enter', DEC, deps)).status, 409);
  assert.equal((await runContests(off, { nowMs: JAN2 })).skipped, true);
});

test('settlement waits for 3 votes and stays inside the cap', async () => {
  const env = { RW_KV: kv(), CONTESTS_ENABLED: 'true', CONTEST_AI_CHECK: 'false', CONTEST_MONTHLY_CAP: '1000' };
  const e = await (await handleContests(post('contests/enter', 'a', { contest: 'creator-reel', title: 'Pine Crest reel', link: 'https://youtu.be/abc' }), env, 'contests/enter', DEC, deps)).json();
  await handleContests(post('contests/vote', 'b', { contest: 'creator-reel', entry: e.id }), env, 'contests/vote', DEC, deps);
  assert.equal((await runContests(env, { nowMs: JAN2, mail: async () => {}, margin: M(100000) })).winners, 0, 'one vote is not enough');
  const env2 = { RW_KV: kv(), CONTESTS_ENABLED: 'true', CONTEST_AI_CHECK: 'false', CONTEST_MONTHLY_CAP: '1000' };
  const e2 = await (await handleContests(post('contests/enter', 'a', { contest: 'creator-reel', title: 'Pine Crest reel', link: 'https://youtu.be/abc' }), env2, 'contests/enter', DEC, deps)).json();
  for (const who of ['b', 'c', 'd']) await handleContests(post('contests/vote', who, { contest: 'creator-reel', entry: e2.id }), env2, 'contests/vote', DEC, deps);
  assert.equal((await runContests(env2, { nowMs: JAN2, mail: async () => {}, margin: M(100000) })).coins, 160, 'a 1000 cap shrinks every prize by the same factor');
});

test('return on rewards: prizes never exceed 20% of what the month earned', async () => {
  assert.equal(prizePool(0, 20000), 0);
  assert.equal(prizePool(40000, 20000), 8000);
  assert.equal(prizePool(500000, 20000), 20000);
  assert.equal(prizePool(100000, 20000, 0.3), 20000);
  const half = scaledContests(9000);
  const paid = half.reduce((t, c) => t + c.prizes.reduce((a, b) => a + b, 0), 0);
  assert.ok(paid <= 9000 && paid > 8000, 'scaled list fits the pool: ' + paid);
  assert.deepEqual(half.find((c) => c.id === 'creator-reel').prizes, [1500, 750, 370]);
  assert.equal(fullPrizeTotal(), 18000);
  const env = { RW_KV: kv(), CONTESTS_ENABLED: 'true', CONTEST_AI_CHECK: 'false' };
  const e = await (await handleContests(post('contests/enter', 'a', { contest: 'creator-reel', title: 'Pine Crest reel', link: 'https://youtu.be/abc' }), env, 'contests/enter', DEC, deps)).json();
  for (const who of ['b', 'c', 'd']) await handleContests(post('contests/vote', who, { contest: 'creator-reel', entry: e.id }), env, 'contests/vote', DEC, deps);
  const none = await runContests(env, { nowMs: JAN2, mail: async () => {}, margin: M(0) });
  assert.equal(none.coins, 0, 'a month that earned nothing pays nothing');
  const view = await (await handleContests(new Request('https://api.test/contests'), env, 'contests', DEC, deps)).json();
  assert.equal(view.pool.soFar, 10000); assert.equal(view.pool.full, 18000); assert.equal(view.pool.sharePct, 20);
});
