import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TAGS, creatorCard, artistCard, propertyCard, policyFor, deckFor, baseScore, classify, canLike, weekStart } from '../worker/lib/match-swipe-core.js';
import { handleMatch, resolveMe } from '../worker/handlers/match-swipe.js';
import { emptyState, learn, rank, affinity, tasteLine, touchDay, rewind, canRewind, features } from '../creators/swipe-core.mjs';
import { limit } from '../worker/lib/tier-matrix.js';
import { SEED_POLICIES } from '../creators/property-terms-core.mjs';

const NOW = Date.parse('2026-11-29T12:00:00Z'), DAY = 86400000;
const CRM = { id: 'c1', seg: 'creator', consent: true, stage: 'new', name: 'Asha Rawat', email: 'asha@x.in', phone: '+91 98765 43210', handle: 'https://instagram.com/asha', createdAt: new Date(NOW - 5 * DAY).toISOString(),
  matchProfile: { niches: ['food', 'culture'], dealModes: ['barter'], platforms: ['instagram'], destinations: ['almora'], profileUrl: 'https://instagram.com/asha', location: { town: 'Haldwani', state: 'Uttarakhand' } } };
const PARTNER = { id: 'p_milan_heights', cat: 'stay', name: 'Milan Heights', area: 'Almora', zone: 'Uttarakhand', verified: 'signed', listingReady: true, partnerUid: 'hostuid', photos: [{ src: '/assets/img/milan.jpg' }], badges: ['verified'] };

test('cards carry tags from data and never private fields', () => {
  const c = creatorCard(CRM.id, CRM, NOW);
  assert.equal(c.key, 'creator-c1');
  assert.equal(c.name, 'Asha R.');
  assert.ok(c.tags.includes('new') && c.tags.includes('barter'));
  assert.ok(!c.tags.includes('verified'), 'not reviewed yet');
  const s = JSON.stringify(c);
  for(const secret of ['asha@x.in', '98765', 'phone', 'email']) assert.ok(!s.includes(secret), secret);
  assert.equal(creatorCard('c2', { ...CRM, consent: false }, NOW), null);
  assert.equal(creatorCard('c3', { ...CRM, stage: 'rejected' }, NOW), null);
  assert.ok(creatorCard('c4', { ...CRM, stage: 'active' }, NOW).tags.includes('verified'));

  const pol = policyFor(PARTNER, SEED_POLICIES);
  const p = propertyCard(PARTNER, pol, NOW);
  assert.equal(p.key, 'property-p_milan_heights');
  assert.ok(['verified', 'open', 'hosted', 'paid'].every((t) => p.tags.includes(t)), p.tags.join());
  assert.ok(!JSON.stringify(p).includes('hostuid') && !JSON.stringify(p).includes('9173'), 'no owner uid or WhatsApp');
  assert.equal(propertyCard({ ...PARTNER, verified: 'pending' }, null, NOW), null);
  const a = artistCard({ id: 'natasha-guleria', name: 'Natasha Guleria', role: 'RoamWise Brand Ambassador', themes: ['spiritual'] });
  assert.ok(a.tags.includes('ambassador') && a.tags.includes('verified'));
  for(const t of [...c.tags, ...p.tags, ...a.tags]) assert.ok(TAGS[t], 'every tag is defined: ' + t);
});

test('deck: opposite side only, liked and blocked hidden, liked-you revealed by plan, top and nearby earned', () => {
  const cards = [propertyCard(PARTNER, policyFor(PARTNER, SEED_POLICIES), NOW), creatorCard('c1', CRM, NOW), propertyCard({ ...PARTNER, id: 'p_two', name: 'Two', zone: 'Himachal Pradesh' }, null, NOW)];
  const viewer = { key: 'creator-c1', role: 'creator', themes: ['food', 'culture'], destinations: ['almora'], modes: ['barter'], region: 'Uttarakhand' };
  const free = deckFor(viewer, cards, { likedYou: ['property-p_milan_heights'], seeLikes: 0 });
  assert.deepEqual(free.cards.map((x) => x.role), ['property', 'property']);
  assert.equal(free.likedYouCount, 1);
  assert.ok(!free.cards[0].tags.includes('likedYou'), 'free plan: count only');
  const plus = deckFor(viewer, cards, { likedYou: ['property-p_milan_heights'], seeLikes: 5 });
  assert.equal(plus.cards[0].key, 'property-p_milan_heights');
  assert.ok(plus.cards[0].tags.includes('likedYou') && plus.cards[0].tags.includes('nearby'));
  assert.equal(deckFor(viewer, cards, { liked: ['property-p_two'], blocked: ['property-p_milan_heights'] }).cards.length, 0);
  assert.ok(baseScore(viewer, plus.cards[0]) >= 80);
  assert.ok(canLike('creator-a', 'property-b') && !canLike('creator-a', 'creator-b'));
  assert.deepEqual(classify('creator-a', [{ from: 'creator-a', to: 'property-b' }, { from: 'property-b', to: 'creator-a' }, { from: 'property-c', to: 'creator-a' }]), { mutual: ['property-b'], incoming: ['property-c'], outgoing: [] });
});

test('plan limits rise with price; Founder = Elite', () => {
  assert.deepEqual(['free', 'plus', 'pro', 'elite', 'founder'].map((t) => limit('matchLikes', t)), [10, 25, 50, 100, 100]);
  assert.deepEqual(['free', 'plus', 'pro', 'elite', 'founder'].map((t) => limit('matchPriority', t)), [1, 3, 5, 10, 10]);
  assert.equal(limit('matchRewinds', 'free'), 0);
  assert.equal(limit('matchSeeLikes', 'elite'), -1);
  assert.equal(weekStart(Date.parse('2026-12-03T10:00:00Z')).toISOString().slice(0, 10), '2026-11-30');
});

test('on-device learning: likes pull similar cards up, passes push them down, exploration stays', () => {
  const food = { key: 'property-a', themes: ['food'], region: 'Uttarakhand', tags: ['verified'], score: 60 };
  const snow = { key: 'property-b', themes: ['snow'], region: 'Ladakh', tags: [], score: 60 };
  let s = emptyState();
  for(let i = 0; i < 3; i++){ s = learn(s, { ...food, key: 'x' + i }, 'like'); s = learn(s, { ...snow, key: 'y' + i }, 'pass'); }
  assert.ok(affinity(s, food) > 0 && affinity(s, snow) < 0);
  const r = rank([snow, food], s, { day: '2026-11-29', explore: 0 });
  assert.equal(r[0].key, 'property-a');
  assert.ok(tasteLine(s).includes('food'));
  assert.ok(features(food).includes('t:food'));
  const many = Array.from({ length: 200 }, (_, i) => ({ key: 'property-z' + i, themes: ['snow'], score: 40 }));
  assert.ok(rank(many, s, { day: '2026-11-29' }).some((x) => x._explore), 'some wildcards');
  assert.ok(rank([food], { ...s, history: [{ k: 'property-a', a: 'pass' }] }).length === 0, 'already swiped hidden');
});

test('streaks and rewinds', () => {
  let s = touchDay(emptyState(), '2026-11-28');
  s = touchDay(s, '2026-11-29');
  assert.equal(s.streak, 2);
  s = learn(s, { key: 'property-a', themes: [] }, 'pass');
  assert.ok(canRewind(s, 3) && !canRewind(s, 0) && canRewind(s, -1));
  assert.equal(rewind(s), 'property-a');
  assert.equal(s.rewindsToday, 1);
  s = learn(s, { key: 'property-b', themes: [] }, 'like');
  assert.equal(rewind(s), '', 'likes are not undone');
});

function fakeWorld(){
  const docs = {
    'ownerListings/hostuid': null, 'selfListing/hostuid': { listed: true, listingId: 'p_milan_heights' },
    'users/hostuid': {}, 'users/creatoruid': { proTier: 'plus', isPro: true, proExpiry: NOW + 30 * DAY },
  };
  const created = [], pushes = [], used = {};
  const deps = {
    now: NOW,
    verify: async (tok) => ({ uid: tok, email: tok === 'creatoruid' ? 'asha@x.in' : 'host@x.in', email_verified: true }),
    get: async (p) => (p in docs ? docs[p] : null),
    query: async (col, f, v) => (col === 'crm' && f === 'email' && v === 'asha@x.in' ? [CRM] : col === 'matchInterest' ? Object.entries(docs).filter(([k, d]) => k.startsWith('matchInterest/') && d && d[f] === v).map(([, d]) => d) : []),
    patch: async (p, v) => { docs[p] = { ...(docs[p] || {}), ...v }; },
    create: async (col, id, v) => { if(docs[col + '/' + id]) return false; docs[col + '/' + id] = v; created.push(col + '/' + id); return true; },
    cards: async () => [propertyCard(PARTNER, policyFor(PARTNER, SEED_POLICIES), NOW), creatorCard('c1', CRM, NOW)],
    push: async (uid, msg) => { pushes.push([uid, msg.title]); return { sent: 1 }; },
    reserve: async (env, o) => { const k = o.service + o.uid; used[k] = (used[k] || 0) + 1; const lim = limit(o.service === 'match-like' ? 'matchLikes' : 'matchPriority', o.tier === 'plus' ? 'plus' : 'free'); return used[k] > lim ? { ok: false, reason: 'daily_limit', limit: lim } : { ok: true, left: lim - used[k] }; },
  };
  return { docs, created, pushes, deps };
}
const env = { FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify({ project_id: 'p', client_email: 'a@p.iam.gserviceaccount.com', private_key: '-----BEGIN PRIVATE KEY-----\nAA\n-----END PRIVATE KEY-----\n' }) };
const call = (deps, path, tok, body) => handleMatch(new Request('https://x/' + path, { method: body ? 'POST' : 'GET', headers: tok ? { authorization: 'Bearer ' + tok, 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined }), env, path, deps).then((r) => r.json().then((j) => ({ status: r.status, ...j })));

test('identity: self-listed host and verified-email creator are linked automatically', async () => {
  const w = fakeWorld();
  const host = await resolveMe({ get: w.deps.get, query: w.deps.query, patch: w.deps.patch, create: w.deps.create }, { uid: 'hostuid' });
  assert.equal(host.key, 'property-p_milan_heights');
  assert.deepEqual(w.docs['listingOwners/property-p_milan_heights'].uid, 'hostuid');
  const cr = await resolveMe({ get: w.deps.get, query: w.deps.query, patch: w.deps.patch, create: w.deps.create }, { uid: 'creatoruid', email: 'asha@x.in', email_verified: true });
  assert.equal(cr.key, 'creator-c1');
  const unverified = await resolveMe({ get: async () => null, query: w.deps.query, patch: w.deps.patch, create: w.deps.create }, { uid: 'z', email: 'asha@x.in', email_verified: false });
  assert.equal(unverified.key, '');
  const taken = await resolveMe({ get: async (p) => (p === 'listingOwners/creator-c1' ? { uid: 'someoneelse' } : null), query: w.deps.query, patch: w.deps.patch, create: w.deps.create }, { uid: 'thief', email: 'asha@x.in', email_verified: true });
  assert.equal(taken.key, '', 'never take over a linked listing');
});

test('swipe flow: preview for visitors, like, mutual match pushes both, plan limit returns 429', async () => {
  const w = fakeWorld();
  const pv = await call(w.deps, 'match/deck', '', null);
  assert.ok(pv.preview && pv.cards.every((c) => c.role === 'property'));
  assert.equal((await call(w.deps, 'match/swipe', '', { to: 'property-p_milan_heights', action: 'like' })).status, 401);
  const deck = await call(w.deps, 'match/deck', 'creatoruid', null);
  assert.equal(deck.me.key, 'creator-c1');
  assert.equal(deck.cards[0].key, 'property-p_milan_heights');
  const l1 = await call(w.deps, 'match/swipe', 'creatoruid', { to: 'property-p_milan_heights', action: 'like' });
  assert.ok(l1.ok && !l1.mutual);
  assert.ok(w.docs['matchInterest/creator-c1__property-p_milan_heights']);
  const l2 = await call(w.deps, 'match/swipe', 'hostuid', { to: 'creator-c1', action: 'like' });
  assert.ok(l2.mutual);
  assert.equal(w.pushes.filter(([, t]) => /match/.test(t)).length, 2);
  assert.equal((await call(w.deps, 'match/swipe', 'hostuid', { to: 'property-x', action: 'like' })).status, 400, 'same side');
  for(let i = 0; i < 10; i++) w.docs['ownerListings/hostuid'] = { key: 'property-p_milan_heights' };
  let last;
  for(let i = 0; i < 12; i++) last = await call(w.deps, 'match/swipe', 'hostuid', { to: 'creator-n' + i, action: 'like' });
  assert.equal(last.status, 429);
  assert.equal(last.upgrade, '/pricing.html#match-limits');
});

test('live partner list + website seed: one Milan Heights, shown as a Hotel with its photos', async () => {
  const { mergePartners, propertyKind } = await import('../worker/lib/match-swipe-core.js');
  const seed = JSON.parse(readFileSync(new URL('../data/partner-seed-public.json', import.meta.url), 'utf8')).list;
  const live = [{ id: 'p_hotel_milan_heights', name: 'Hotel Milan Heights', cat: 'stay', zone: 'Almora', area: 'Milan Chowk', verified: 'signed', listingReady: true, badges: ['signature', 'local'] }];
  const merged = mergePartners(live, seed).filter((p) => /milan/i.test(p.name));
  assert.equal(merged.length, 1);
  const c = propertyCard(merged[0], policyFor(merged[0], SEED_POLICIES), NOW);
  assert.equal(c.key, 'property-p_milan_heights');
  assert.equal(c.name, 'Milan Heights');
  assert.equal(c.kind, 'Hotel');
  assert.match(c.photo, /^\/assets\/property-photos\/milan-heights/);
  assert.ok(c.photos.length >= 2);
  assert.equal(propertyKind({ name: 'Soulmate Homestay' }), 'Homestay');
  assert.equal(propertyKind({ name: 'X', propertyType: 'forest resort' }), 'Forest resort');
  assert.ok(!c.tags.includes('founding'));
});

test('data/partner-seed-public.json matches partners-data.js', async () => {
  const { buildPublicSeed } = await import('../tools/build-partner-public.mjs');
  const fresh = buildPublicSeed(readFileSync(new URL('../partners-data.js', import.meta.url), 'utf8'));
  const file = JSON.parse(readFileSync(new URL('../data/partner-seed-public.json', import.meta.url), 'utf8')).list;
  assert.deepEqual(file, JSON.parse(JSON.stringify(fresh)), 'run node tools/build-partner-public.mjs');
  assert.ok(!JSON.stringify(file).match(/supportEmail|wa\.me|\+91|[0-9]{10}|[a-z0-9._-]+@[a-z0-9-]+\./i), 'no contact details');
});
