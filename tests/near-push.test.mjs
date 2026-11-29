import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { coarse, validPoint, weekKey, picksPerWeek, gapDays, isDue, nearestVillages, nearestStay, activePromos, choose, compose, seenAfter } from '../worker/lib/near-core.js';
import { handleNearPush, runNearPush } from '../worker/handlers/near-push.js';
import { pushToUid, safeLink, uidForVerifiedEmail } from '../worker/lib/push-notify.js';
import { preferenceAllows } from '../worker/lib/notification-policy.js';

const INDEX = JSON.parse(readFileSync(new URL('../itinerary-library/villages/near-index.json', import.meta.url), 'utf8'));
const PROMOS = JSON.parse(readFileSync(new URL('../data/promos.json', import.meta.url), 'utf8'));
const DAY = 86400000, NOW = Date.parse('2026-12-02T05:30:00Z');
const ALMORA = { la: 29.6, lo: 79.7 };

test('only a coarse point inside India is kept', () => {
  assert.equal(coarse(29.59731), 29.6);
  assert.equal(coarse(79.6649), 79.7);
  assert.ok(validPoint(29.6, 79.7));
  assert.ok(!validPoint(51.5, -0.1));
  assert.ok(!validPoint(NaN, 79));
});

test('weekly picks rise with the plan and are spread out; Founder = Elite', () => {
  assert.deepEqual(['free', 'plus', 'pro', 'elite', 'founder'].map(picksPerWeek), [1, 2, 3, 4, 4]);
  assert.deepEqual([1, 2, 3, 4].map(gapDays), [6, 3, 2, 1]);
  const wk = weekKey(NOW);
  assert.ok(isDue({ last_sent: 0 }, 'free', NOW));
  assert.ok(!isDue({ last_sent: NOW - 2 * DAY, week: wk, week_n: 0 }, 'free', NOW), 'free waits 6 days');
  assert.ok(isDue({ last_sent: NOW - DAY, week: wk, week_n: 1 }, 'elite', NOW));
  assert.ok(!isDue({ last_sent: NOW - 3 * DAY, week: wk, week_n: 4 }, 'elite', NOW), 'weekly allowance used');
  assert.equal(weekKey(Date.parse('2026-12-06T20:00:00Z')), weekKey(NOW), 'same week until Monday');
});

test('nearest villages come from the compact index, closest first, skipping ones already sent', () => {
  const v = nearestVillages(INDEX, ALMORA.la, ALMORA.lo, { max: 3 });
  assert.equal(v.length, 3);
  assert.ok(v[0].km <= v[1].km && v[1].km <= v[2].km);
  assert.ok(v[0].km < 40, 'a village within 40 km of Almora');
  const again = nearestVillages(INDEX, ALMORA.la, ALMORA.lo, { max: 3, seen: [v[0].id] });
  assert.notEqual(again[0].id, v[0].id);
  assert.deepEqual(nearestVillages(INDEX, 13.1, 80.3, { max: 3 }), [], 'Chennai: nothing within a weekend drive');
});

test('choose follows the switches: travel picks need Travel ideas, offers need Offers and come weekly', () => {
  const villages = nearestVillages(INDEX, ALMORA.la, ALMORA.lo, { max: 2 }), promos = activePromos(PROMOS, NOW);
  assert.ok(promos.length && promos.every((p) => ['shop', 'offer', 'promo', 'event'].includes(p.kind)));
  assert.equal(choose({ prefs: {}, row: {}, villages, promos, nowMs: NOW }), null);
  assert.equal(choose({ prefs: { travel: true }, row: {}, villages, promos, nowMs: NOW }).kind, 'village');
  assert.equal(choose({ prefs: { travel: true }, row: { last_kind: 'village' }, villages, promos, nowMs: NOW }).kind, 'itinerary');
  const stay = nearestStay([{ stay: 'milan-heights', property: 'Milan Heights', town: 'Almora', lat: 29.59, lng: 79.66, nightly: 2500 }], ALMORA.la, ALMORA.lo);
  assert.equal(choose({ prefs: { travel: true }, row: { last_kind: 'itinerary' }, villages, stay, promos, nowMs: NOW }).kind, 'stay');
  assert.equal(choose({ prefs: { travel: true, offers: true }, row: { last_kind: 'stay' }, villages, stay, promos, nowMs: NOW }).kind, 'offer');
  assert.equal(choose({ prefs: { travel: true, offers: true }, row: { last_kind: 'stay', last_offer: NOW - 2 * DAY }, villages, stay, promos, nowMs: NOW }).kind, 'village', 'offers at most weekly');
  assert.equal(choose({ prefs: { offers: true }, row: {}, villages, promos, nowMs: NOW }).kind, 'offer');
});

test('messages are specific, link only to RoamWise, and paid plans get a drive time', () => {
  const v = nearestVillages(INDEX, ALMORA.la, ALMORA.lo, { max: 1 })[0];
  const free = compose({ kind: 'village', village: v }, null);
  assert.match(free.body, /\d+ km away/);
  assert.equal(free.url, '/?village=' + v.id);
  const paid = compose({ kind: 'itinerary', village: v }, { minutes: 75, delayMin: 12 });
  assert.match(paid.body, /about 1 h 15 min by road \(traffic adds 12 min today\)/);
  assert.equal(safeLink('/?village=x'), 'https://www.roamwise.co.in/?village=x');
  assert.equal(safeLink('https://evil.example/'), 'https://www.roamwise.co.in/');
  assert.equal(seenAfter({ seen: 'a,b' }, { kind: 'village', village: { id: 'c' } }), 'a,b,c');
});

test('partner category is on by default; travel and offers stay opt-in', () => {
  assert.ok(preferenceAllows('partner', {}));
  assert.ok(!preferenceAllows('partner', { partner: false }));
  assert.ok(!preferenceAllows('travel', {}));
});

test('pushToUid reads tokens server-side, honours the switch and prunes dead tokens', async () => {
  const sent = [], pruned = [];
  const user = { notificationPrefs: {}, pushTokens: { d1: { token: 'T1' }, d2: { token: 'T2' } } };
  const deps = { user: async () => user, send: async (t, m) => { sent.push([t, m]); return t === 'T2' ? { ok: false, status: 404, body: {} } : { ok: true }; }, prune: async (uid, p) => pruned.push(...p) };
  const r = await pushToUid({}, 'uid_1', { category: 'partner', title: 'New booking', body: 'Milan Heights · 3 to 5 Dec', url: '/partner/' }, deps);
  assert.equal(r.sent, 1);
  assert.equal(sent[0][1].url, 'https://www.roamwise.co.in/partner/');
  assert.deepEqual(pruned, ['pushTokens.d2']);
  assert.equal((await pushToUid({}, 'uid_1', { category: 'travel', title: 'x', body: 'y' }, deps)).reason, 'no_consent');
  assert.equal((await pushToUid({}, '../users', { category: 'partner', title: 'x', body: 'y' }, deps)).reason, 'no_uid');
  assert.equal(await uidForVerifiedEmail({}, 'not-an-email', { lookup: async () => 'u' }), null);
});

function fakeD1(){
  const rows = new Map();
  const stmt = (sql, a) => ({
    async first(){ if(/^SELECT la/.test(sql)) return rows.get(a[0]) || null; return null; },
    async all(){ return { results: [...rows.values()].filter((r) => r.updated > a[0] && r.last_sent < a[1]).sort((x, y) => x.last_sent - y.last_sent).slice(0, a[2]) }; },
    async run(){
      if(/^DELETE/.test(sql)) rows.delete(a[0]);
      else if(/^INSERT/.test(sql)){ const o = rows.get(a[0]) || { last_sent: 0, week: '', week_n: 0, last_kind: '', last_offer: 0, seen: '' }; rows.set(a[0], { ...o, uid: a[0], la: a[1], lo: a[2], updated: a[3] }); }
      else if(/^UPDATE/.test(sql)){ const o = rows.get(a[6]); Object.assign(o, { last_sent: a[0], week: a[1], week_n: a[2], last_kind: a[3], last_offer: a[4], seen: a[5] }); }
      return {};
    } });
  return { rows, prepare(sql){ return { bind(...a){ return stmt(sql, a); } }; } };
}
const req = (body, auth = 'Bearer tok') => new Request('https://x/push/near', { method: 'POST', headers: auth ? { authorization: auth, 'content-type': 'application/json' } : {}, body: JSON.stringify(body) });
const SA = JSON.stringify({ project_id: 'p', client_email: 'a@p.iam.gserviceaccount.com', private_key: '-----BEGIN PRIVATE KEY-----\nAA\n-----END PRIVATE KEY-----\n' });

test('POST /push/near stores only a rounded point for the signed-in person, and off deletes it', async () => {
  const env = { DB: fakeD1(), FIREBASE_SERVICE_ACCOUNT_JSON: SA }, deps = { verify: async () => ({ uid: 'u1' }), now: NOW };
  assert.equal((await handleNearPush(req({ la: 29.6, lo: 79.7 }, ''), env, deps)).status, 401);
  const r = await handleNearPush(req({ la: 29.59731, lo: 79.66491 }), env, deps);
  assert.equal(r.status, 200);
  assert.deepEqual([env.DB.rows.get('u1').la, env.DB.rows.get('u1').lo], [29.6, 79.7]);
  assert.equal((await handleNearPush(req({ la: 51.5, lo: -0.1 }), env, deps)).status, 422);
  await handleNearPush(req({ off: true }), env, deps);
  assert.equal(env.DB.rows.size, 0);
});

test('daily run sends one pick per due person, records it, and respects the plan', async () => {
  const env = { DB: fakeD1() }, pushes = [];
  for(const [uid, la, lo] of [['free1', 29.6, 79.7], ['elite1', 29.6, 79.7], ['off1', 29.6, 79.7], ['gone', 29.6, 79.7]])
    env.DB.rows.set(uid, { uid, la, lo, updated: NOW - DAY, last_sent: 0, week: '', week_n: 0, last_kind: '', last_offer: 0, seen: '' });
  const users = { free1: { notificationPrefs: { travel: true } }, elite1: { notificationPrefs: { travel: true, offers: true }, proTier: 'elite', isPro: true, proExpiry: NOW + 30 * DAY }, off1: { notificationPrefs: {} }, gone: null };
  const deps = { user: async (u) => users[u], index: async () => INDEX, stays: async () => [], promos: async () => PROMOS, push: async (uid, msg) => { pushes.push([uid, msg]); return { sent: 1 }; } };
  const out = await runNearPush(env, { deps, now: NOW });
  assert.equal(out.sent, 2);
  assert.equal(out.removed, 1);
  assert.ok(pushes.every(([, m]) => /^\/\?village=|^\//.test(m.url)));
  assert.equal(env.DB.rows.get('free1').week_n, 1);
  const again = await runNearPush(env, { deps, now: NOW + DAY });
  assert.equal(pushes.filter(([u]) => u === 'free1').length, 1, 'free: one a week');
  assert.ok(again.sent >= 0);
});
