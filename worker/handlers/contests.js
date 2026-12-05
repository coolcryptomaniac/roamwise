/* ============================================================================
   worker/handlers/contests.js — monthly contests that run themselves (rules: lib/contests-core.mjs)
   ============================================================================
   GET  /contests                 public: this month's contests, live entries with votes, referral leaderboard,
                                  last month's winners
   POST /contests/enter           signed-in, verified email: { contest, title, caption, link }  one entry per contest a month
   POST /contests/vote            signed-in, verified email: { contest, entry }  up to 3 votes per contest a month
   GET  /admin/contests           admin: entries, flags and payouts
   runContests(env)               daily: on the first days of a month, settles the month before: recounts votes,
                                  picks winners, credits RoamWise coins (idempotent), emails winners.

   Switch: CONTESTS_ENABLED="true" (off: page shows "coming soon", nothing is credited).
   Budget: the month's prizes come from the month's earnings: at most CONTEST_MARGIN_SHARE (default 0.2, max 0.3) of
   RoamWise's own margin on that month's bookings (stay-books.js), never more than CONTEST_MONTHLY_CAP (default 20000)
   and kept inside PROMO_MONTHLY_CAP with referral rewards. A smaller pool shrinks every prize by the same factor.
   KV: centry:<period>:<contest>:<id> · cmine:<period>:<contest>:<uidhash> (entry id) · cvote:<period>:<contest>:<uidhash>
       (entry ids voted) · csettled:<period> · cstats = { months: { YYYY-MM: coins } }
   ========================================================================= */
import { json } from '../lib/http.js';
import { verifyFirebaseIdToken } from '../lib/firebase-verify.js';
import { sha256Hex, walletKey, emptyWallet } from '../lib/wallet-core.js';
import { addBonusCoins } from '../lib/referral-core.js';
import { sendMail } from '../lib/mailer.js';
import { requireAdmin } from './company-ledger.js';
import { monthMargin } from './stay-books.js';
import { CONTESTS, contestById, CONTEST_CAP_DEFAULT, prizeShare, prizePool, scaledContests, fullPrizeTotal, period, previousPeriod, periodEndsAt, publicName, checkEntry, checkVote, pickWinners, referralScores, aiEntryPrompt, VOTES_PER_CONTEST, MIN_VOTES_TO_WIN } from '../lib/contests-core.mjs';

const FIREBASE_PROJECT = 'roamwisepro';
const AI_MODEL = '@cf/meta/llama-3.1-8b-instruct';
const AI_PER_DAY = 40;
const TTL = 400 * 86400;
const getJ = (env, k) => env.RW_KV.get(k, 'json');
const putJ = (env, k, v, opt) => env.RW_KV.put(k, JSON.stringify(v), opt);
const enabled = (env) => env.CONTESTS_ENABLED === 'true';
const cap = (env) => (Number(env.CONTEST_MONTHLY_CAP) > 0 ? Number(env.CONTEST_MONTHLY_CAP) : CONTEST_CAP_DEFAULT);
const uidHash = async (uid) => (await sha256Hex('rw-contest:' + uid)).slice(0, 32);

async function listAll(env, prefix, max = 2000) {
  const out = []; let cursor;
  do {
    const page = await env.RW_KV.list({ prefix, cursor });
    for (const k of page.keys) { if (out.length >= max) return out; out.push(k.name); }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return out;
}

async function signedIn(request, deps) {
  const m = /^Bearer\s+(.+)$/i.exec(request.headers.get('authorization') || '');
  if (!m) return null;
  try {
    const c = await (deps.verifyIdToken || verifyFirebaseIdToken)(m[1], FIREBASE_PROJECT);
    return c && (c.user_id || c.sub) && c.email ? { uid: c.user_id || c.sub, email: String(c.email).toLowerCase(), verified: c.email_verified === true, name: c.name || '' } : null;
  } catch (_) { return null; }
}

async function aiCheck(env, c, e, nowMs) {
  if (env.CONTEST_AI_CHECK === 'false' || !(env.AI && env.AI.run)) return null;
  const msgs = aiEntryPrompt(c, e), key = 'caimod:' + (await sha256Hex(JSON.stringify(msgs))).slice(0, 32);
  const hit = await getJ(env, key); if (hit) return hit;
  const dayKey = 'caimod-count:' + new Date(nowMs).toISOString().slice(0, 10), used = Number(await env.RW_KV.get(dayKey)) || 0;
  if (used >= AI_PER_DAY) return null;
  await env.RW_KV.put(dayKey, String(used + 1), { expirationTtl: 2 * 86400 });
  try {
    const r = await env.AI.run(AI_MODEL, { messages: msgs, max_tokens: 80 });
    const m = /\{[\s\S]*\}/.exec(String((r && (r.response || r.result)) || ''));
    const j = m ? JSON.parse(m[0]) : null;
    const out = j && typeof j.ok === 'boolean' ? { ok: j.ok, reason: String(j.reason || '').slice(0, 120) } : null;
    if (out) await putJ(env, key, out, { expirationTtl: 90 * 86400 });
    return out;
  } catch (_) { return null; }
}

async function entriesOf(env, p, cid) {
  const keys = await listAll(env, 'centry:' + p + ':' + cid + ':', 1000);
  return (await Promise.all(keys.map((k) => getJ(env, k)))).filter(Boolean);
}
/* Votes are recounted from voter records, so a lost write to an entry's counter never decides a winner. */
async function recount(env, p, cid) {
  const counts = new Map();
  for (const k of await listAll(env, 'cvote:' + p + ':' + cid + ':', 20000)) for (const id of (await getJ(env, k)) || []) counts.set(id, (counts.get(id) || 0) + 1);
  return counts;
}
async function referralRows(env, p) {
  const claims = (await Promise.all((await listAll(env, 'refclaim:', 3000)).map((k) => getJ(env, k)))).filter(Boolean);
  return referralScores(claims, p).map((r) => ({ ...r, uid: null, name: publicName('', r.email) }));
}

/* The prize pool earned so far this month (refreshed every 6 hours). */
async function poolSoFar(env, p, deps) {
  const k = 'cpool:' + p, hit = await getJ(env, k);
  if (hit) return hit;
  let margin = 0; try { margin = await (deps.monthMargin || monthMargin)(env, p); } catch (_) { margin = 0; }
  const v = { margin, pool: prizePool(margin, cap(env), prizeShare(env.CONTEST_MARGIN_SHARE)), full: fullPrizeTotal() };
  await putJ(env, k, v, { expirationTtl: 6 * 3600 });
  return v;
}

async function publicView(env, nowMs, deps = {}) {
  const p = period(nowMs), last = previousPeriod(p);
  const pool = await poolSoFar(env, p, deps);
  const out = { enabled: enabled(env), period: p, pool: { soFar: pool.pool, full: pool.full, sharePct: Math.round(prizeShare(env.CONTEST_MARGIN_SHARE) * 100) }, endsAt: periodEndsAt(p), votesPerContest: VOTES_PER_CONTEST, minVotesToWin: MIN_VOTES_TO_WIN, contests: [], winners: (await getJ(env, 'csettled:' + last)) || null };
  for (const c of CONTESTS) {
    const row = { id: c.id, kind: c.kind, title: c.title, short: c.short, how: c.how, linkHint: c.linkHint || null, prizes: c.prizes };
    if (c.kind === 'vote') {
      row.entries = (await entriesOf(env, p, c.id)).filter((e) => e.status === 'live')
        .map((e) => ({ id: e.id, title: e.title, caption: e.caption, link: e.link, name: e.name, votes: e.votes || 0, at: e.at }))
        .sort((a, b) => b.votes - a.votes || a.at.localeCompare(b.at)).slice(0, 100);
    } else {
      row.leaders = (await referralRows(env, p)).sort((a, b) => b.score - a.score || a.at.localeCompare(b.at)).slice(0, 10).map((r) => ({ name: r.name, score: r.score }));
    }
    out.contests.push(row);
  }
  if (out.winners) out.winners = { period: out.winners.period, winners: (out.winners.winners || []).map((w) => ({ contest: w.contest, rank: w.rank, name: w.name, title: w.title, coins: w.coins })) };
  return out;
}

export async function handleContests(request, env, path, nowMs = Date.now(), deps = {}) {
  if (!env.RW_KV) return json({ error: 'not_configured' }, 501);
  if (path === 'contests' && request.method === 'GET') {
    const cacheKey = 'cview:' + Math.floor(nowMs / 60000);
    const hit = deps.noCache ? null : await getJ(env, cacheKey);
    const v = hit || await publicView(env, nowMs, deps);
    if (!hit && !deps.noCache) await putJ(env, cacheKey, v, { expirationTtl: 120 });
    return json(v);
  }
  if (path === 'admin/contests' && request.method === 'GET') {
    const auth = await requireAdmin(request, env, deps);
    if (auth.error) return auth.error;
    const p = period(nowMs), all = {};
    for (const c of CONTESTS.filter((x) => x.kind === 'vote')) all[c.id] = await entriesOf(env, p, c.id);
    return json({ period: p, entries: all, stats: (await getJ(env, 'cstats')) || {}, lastSettled: await getJ(env, 'csettled:' + previousPeriod(p)) });
  }
  if (request.method !== 'POST' || (path !== 'contests/enter' && path !== 'contests/vote')) return json({ error: 'not_found' }, 404);
  if (!enabled(env)) return json({ error: 'closed', message: 'Contests open soon.' }, 409);
  const user = await signedIn(request, deps);
  if (!user) return json({ error: 'unauthorized', message: 'Sign in to take part.' }, 401);
  if (!user.verified) return json({ error: 'unverified', message: 'Verify your email first (check your inbox), then try again.' }, 403);
  let b = {}; try { b = JSON.parse((await request.text()).slice(0, 4000) || '{}'); } catch (_) { return json({ error: 'bad_request' }, 400); }
  const c = contestById(String(b.contest || ''));
  if (!c) return json({ error: 'invalid', message: 'Unknown contest.' }, 422);
  const p = period(nowMs), h = await uidHash(user.uid);

  if (path === 'contests/enter') {
    const chk = checkEntry(c, b);
    if (chk.error) return json({ error: 'invalid', message: chk.error }, 422);
    const mineKey = 'cmine:' + p + ':' + c.id + ':' + h;
    if (await env.RW_KV.get(mineKey)) return json({ error: 'duplicate', message: 'You already have an entry in this contest this month.' }, 409);
    const ai = await aiCheck(env, c, chk.entry, nowMs);
    if (ai && ai.ok === false) return json({ error: 'rejected', message: 'We could not accept this entry (' + (ai.reason || 'it does not fit the contest') + '). Edit it and try again.' }, 422);
    const id = 'e' + (await sha256Hex(user.uid + ':' + c.id + ':' + p)).slice(0, 14);
    const entry = { id, contest: c.id, period: p, uid: user.uid, email: user.email, name: publicName(user.name, user.email), ...chk.entry, votes: 0, status: 'live', at: new Date(nowMs).toISOString(), ai: ai ? 'ok' : 'skipped' };
    await putJ(env, 'centry:' + p + ':' + c.id + ':' + id, entry, { expirationTtl: TTL });
    await env.RW_KV.put(mineKey, id, { expirationTtl: TTL });
    return json({ ok: true, id, message: 'You are in! Share your entry so friends can vote.' });
  }

  const entryKey = 'centry:' + p + ':' + c.id + ':' + String(b.entry || '').replace(/[^a-z0-9]/g, '').slice(0, 20);
  const entry = await getJ(env, entryKey);
  const voteKey = 'cvote:' + p + ':' + c.id + ':' + h;
  const mine = (await getJ(env, voteKey)) || [];
  const v = checkVote({ voterUid: user.uid, entry, myVotes: mine });
  if (v.error) return json({ error: 'invalid', message: v.error }, 422);
  await putJ(env, voteKey, [...mine, entry.id], { expirationTtl: TTL });
  await putJ(env, entryKey, { ...entry, votes: (entry.votes || 0) + 1 }, { expirationTtl: TTL });
  return json({ ok: true, votesLeft: VOTES_PER_CONTEST - mine.length - 1 });
}

async function creditCoins(env, email, refId, coins, note, nowMs) {
  const key = await walletKey(email);
  const w = (await getJ(env, 'wallet:' + key)) || emptyWallet(email);
  const r = addBonusCoins(w, { refId, coins, note }, nowMs);
  if (!r.duplicate) await putJ(env, 'wallet:' + key, r.wallet);
  return !r.duplicate;
}

/* Daily. Settles last month once (first 7 days of the new month, so a missed cron day still settles). */
export async function runContests(env, { nowMs = Date.now(), mail = sendMail, margin: marginFn = monthMargin } = {}) {
  if (!env.RW_KV || !enabled(env)) return { skipped: true };
  const p = period(nowMs), last = previousPeriod(p);
  if (Number(new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric' }).format(new Date(nowMs))) > 7) return { waiting: true };
  if (await env.RW_KV.get('csettled:' + last)) return { settled: 'already' };
  const stats = (await getJ(env, 'cstats')) || { months: {} };
  const refStats = (await getJ(env, 'refstats')) || { months: {} };
  const promoCap = Number(env.PROMO_MONTHLY_CAP) > 0 ? Number(env.PROMO_MONTHLY_CAP) : 50000;
  let earned = 0; try { earned = await marginFn(env, last); } catch (_) { return { waiting: 'margin unavailable' }; }
  const pool = prizePool(earned, cap(env), prizeShare(env.CONTEST_MARGIN_SHARE));
  let budget = Math.max(0, Math.min(pool, promoCap - ((refStats.months || {})[p] || 0) - ((stats.months || {})[p] || 0)));
  const winners = [];
  for (const c of scaledContests(budget)) {
    let rows;
    if (c.kind === 'vote') {
      const counts = await recount(env, last, c.id);
      rows = (await entriesOf(env, last, c.id)).filter((e) => e.status === 'live').map((e) => ({ uid: e.uid, email: e.email, name: e.name, entryId: e.id, title: e.title, score: counts.get(e.id) || 0, at: e.at }));
    } else rows = await referralRows(env, last);
    for (const w of pickWinners(c, rows, budget)) {
      const fresh = await creditCoins(env, w.email, 'contest:' + last + ':' + c.id + ':' + w.rank, w.coins, c.title + ' ' + last + ': #' + w.rank + ' prize', nowMs);
      if (fresh) {
        budget -= w.coins;
        stats.months[p] = ((stats.months || {})[p] || 0) + w.coins;
        try {
          await mail(env, { to: w.email, subject: 'You won: ' + c.title + ' (' + last + ')', text: ['Congratulations ' + w.name + '!', '',
            'You placed #' + w.rank + ' in the RoamWise ' + c.title + ' for ' + last + '. We have added ' + w.coins + ' RoamWise coins to your wallet.',
            'Use them on any stay or in the RoamWise shop within 180 days: https://roamwise.co.in/wallet/', '',
            'Coins are RoamWise credit, not cash, and cannot be transferred.', '', 'Warm regards,', 'Mohit Pandey', 'Founder, RoamWise'].join('\n') });
        } catch (_) { /* coins are credited either way */ }
      }
      winners.push({ contest: c.id, ...w });
    }
  }
  await putJ(env, 'cstats', stats);
  await putJ(env, 'csettled:' + last, { period: last, at: new Date(nowMs).toISOString(), margin: earned, pool, winners: winners.map((w) => ({ contest: w.contest, rank: w.rank, name: w.name, title: w.title, coins: w.coins, entryId: w.entryId })) }, { expirationTtl: TTL * 3 });
  return { settled: last, margin: earned, pool, winners: winners.length, coins: winners.reduce((t, w) => t + w.coins, 0) };
}
