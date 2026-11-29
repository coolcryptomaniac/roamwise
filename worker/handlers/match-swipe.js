/* worker/handlers/match-swipe.js — RoamWise Match: the creator <-> property swipe deck.

   GET  /match/me      who you are in Match (creator or property), your plan's allowances and what is waiting
   GET  /match/deck    your deck: the other side, ranked; ?preview=creator|property for visitors (public cards only)
   POST /match/swipe   {to, action: 'like'|'priority'}  (passes never leave the device)
   POST /match/report  {key, reason, note}  report or block; the card never shows to you again

   Who you are (no admin step for verified owners): ownerListings/{uid} (admin link) wins; else your self-listed
   property (selfListing/{uid}); else your creator application whose email matches your VERIFIED sign-in email.
   The first time, the Worker writes the same ownerListings/listingOwners link an admin would, so the existing
   /creators/matches.html contact-card rules (mutual yes only) work unchanged.

   Likes are the same matchInterest docs as before; the Worker writes them after checking the plan allowance
   (tier-matrix.js matchLikes / matchPriority, D1 meter). On a mutual like both sides get a push ("It's a match").
   Nothing here can pay, book or reveal a number. */
import { json } from '../lib/http.js';
import { verifyFirebaseIdToken } from '../lib/firebase-verify.js';
import { getServiceAccountAccessToken, parseServiceAccount } from '../lib/service-account.js';
import { getDoc, updateDoc, createDocIfAbsent, queryEqualsString } from '../lib/firestore-rest.js';
import { managedAITier } from '../lib/ai-entitlements.js';
import { limit as tierLimit } from '../lib/tier-matrix.js';
import { reserve, remaining } from '../lib/metered-services.js';
import { pushToUid, pushDeps } from '../lib/push-notify.js';
import { SEED_POLICIES, mergePolicies } from '../../creators/property-terms-core.mjs';
import { TAGS, validKey, roleOf, opposite, pairId, safeId, canLike, creatorCard, artistCard, propertyCard, policyFor, mergePartners, deckFor, classify, viewerProfile, REPORT_REASONS, weekStart } from '../lib/match-swipe-core.js';

const SITE = 'https://www.roamwise.co.in';
const CACHE_SECONDS = 1800;

function ctxOf(env, deps){
  let a = null;
  const auth = async () => { if(!a) a = { projectId: parseServiceAccount(env).project_id, token: await getServiceAccountAccessToken(env) }; return a; };
  return {
    get: deps.get || (async (path) => { const x = await auth(); return getDoc(env, x.token, x.projectId, path); }),
    query: deps.query || (async (col, field, value, n) => { const x = await auth(); return queryEqualsString(env, x.token, x.projectId, col, field, value, n); }),
    patch: deps.patch || (async (path, values) => { const x = await auth(); return updateDoc(env, x.token, x.projectId, path, values); }),
    create: deps.create || (async (col, id, values) => { const x = await auth(); return createDocIfAbsent(env, x.token, x.projectId, col, id, values); }),
    site: deps.site || (async (path) => { const r = await fetch(SITE + path, { cf: { cacheTtl: 3600, cacheEverything: true } }); return r.ok ? r.json() : null; }),
    push: deps.push || ((uid, msg) => pushToUid(env, uid, msg, pushDeps(env))),
  };
}

async function signedIn(request, env, deps){
  const m = /^Bearer\s+(.+)$/i.exec(request.headers.get('authorization') || '');
  if(!m) return null;
  try{ return await (deps.verify || verifyFirebaseIdToken)(m[1], parseServiceAccount(env).project_id); }catch(_){ return null; }
}

/* Resolve (and on first use, link) the caller's Match identity. */
export async function resolveMe(c, claims){
  const uid = claims.uid;
  const linked = await c.get('ownerListings/' + uid).catch(() => null);
  if(linked && validKey(linked.key)) return { key: linked.key, linked: true };
  let key = '';
  const sl = await c.get('selfListing/' + uid).catch(() => null);
  if(sl && sl.listed === true && sl.listingId) key = 'property-' + safeId(sl.listingId);
  if(!key && claims.email && claims.email_verified === true){
    const email = String(claims.email).toLowerCase();
    const rows = await c.query('crm', 'email', email, 5).catch(() => []);
    const mine = (rows || []).find((r) => r.seg === 'creator' && r.consent === true);
    if(mine) key = 'creator-' + safeId(mine.id);
  }
  if(!key) return { key: '', linked: false };
  const owner = await c.get('listingOwners/' + key).catch(() => null);
  if(owner && owner.uid && owner.uid !== uid) return { key: '', linked: false, conflict: true };
  if(!owner) await c.create('listingOwners', key, { uid, linkedBy: 'match-auto', at: new Date() }).catch(() => null);
  await c.patch('ownerListings/' + uid, { key }).catch(() => null);
  return { key, linked: true, auto: true };
}

/* All public-safe cards, built once per half hour and shared by everyone (edge cache). */
async function allCards(c, env, deps, nowMs){
  const build = async () => {
    const [partners, seed, pol, artists, crm] = await Promise.all([
      c.get('config/partners').catch(() => null), c.site('/data/partner-seed-public.json').catch(() => null), c.get('config/creatorPolicies').catch(() => null),
      c.site('/creators/artists-data.json').catch(() => null), c.query('crm', 'seg', 'creator', 400).catch(() => []),
    ]);
    const policies = mergePolicies(SEED_POLICIES, (pol && Array.isArray(pol.list)) ? pol.list : []);
    const props = mergePartners((partners && partners.list) || [], (seed && seed.list) || []).map((p) => propertyCard(p, policyFor(p, policies), nowMs)).filter(Boolean);
    const arts = ((artists && artists.artists) || []).map(artistCard).filter(Boolean);
    const creators = (crm || []).map((r) => creatorCard(r.id, r, nowMs)).filter(Boolean);
    const seen = new Set();
    return [...props, ...arts, ...creators].filter((x) => (seen.has(x.key) ? false : seen.add(x.key)));
  };
  if(deps.cards) return deps.cards();
  const cache = typeof caches !== 'undefined' ? caches.default : null, ck = 'https://rw-cache.internal/match/cards/v2';
  if(cache){ const hit = await cache.match(ck).catch(() => null); if(hit) return hit.json(); }
  const cards = await build();
  if(cache) await cache.put(ck, new Response(JSON.stringify(cards), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=' + CACHE_SECONDS } })).catch(() => null);
  return cards;
}

async function interests(c, key){
  const [o, i] = await Promise.all([c.query('matchInterest', 'from', key, 500).catch(() => []), c.query('matchInterest', 'to', key, 500).catch(() => [])]);
  return classify(key, [...o, ...i]);
}

async function blockedKeys(env, uid){
  if(!env.DB || !uid) return [];
  const r = await env.DB.prepare('SELECT key FROM match_blocks WHERE uid = ?').bind(uid).all().catch(() => ({ results: [] }));
  return ((r && r.results) || []).map((x) => x.key);
}

function allowances(tier){
  return { likes: tierLimit('matchLikes', tier), priority: tierLimit('matchPriority', tier), rewinds: tierLimit('matchRewinds', tier), seeLikes: tierLimit('matchSeeLikes', tier) };
}

async function ownerUid(c, key){
  const o = await c.get('listingOwners/' + key).catch(() => null);
  return o && typeof o.uid === 'string' ? o.uid : '';
}

export async function handleMatch(request, env, path, deps = {}){
  const now = deps.now || Date.now();
  if(!deps.get && !env.FIREBASE_SERVICE_ACCOUNT_JSON) return json({ error: 'not_configured' }, 501);
  const c = ctxOf(env, deps), url = new URL(request.url);
  const claims = await signedIn(request, env, deps);

  if(path === 'match/deck' && request.method === 'GET'){
    const cards = await allCards(c, env, deps, now);
    const previewRole = url.searchParams.get('preview');
    if(!claims || previewRole){
      /* Visitors: properties are public; creators shown only from the public artist roster. */
      const want = previewRole === 'property' ? 'creator' : 'property';
      const pub = cards.filter((x) => x.role === want && (want === 'property' || x.tags.includes('ambassador') || /^\/assets\//.test(x.photo)));
      return json({ preview: true, tags: TAGS, ...deckFor({ role: opposite(want), key: '' }, pub, { max: 12 }) });
    }
    const me = await resolveMe(c, claims);
    if(!me.key) return json({ preview: true, linked: false, conflict: !!me.conflict, tags: TAGS, ...deckFor({ role: 'creator', key: '' }, cards.filter((x) => x.role === 'property'), { max: 12 }) });
    const user = await c.get('users/' + claims.uid).catch(() => null), tier = managedAITier(user || {});
    const [mine, blocked] = await Promise.all([interests(c, me.key), blockedKeys(env, claims.uid)]);
    const myCard = cards.find((x) => x.key === me.key);
    const al = allowances(tier);
    const deck = deckFor(viewerProfile(me.key, myCard), cards, { liked: [...mine.outgoing, ...mine.mutual], blocked, likedYou: mine.incoming, seeLikes: al.seeLikes });
    return json({ preview: false, me: { key: me.key, role: roleOf(me.key), name: myCard ? myCard.name : '' }, tier, allowances: al, tags: TAGS, ...deck });
  }

  if(!claims) return json({ error: 'signin_required' }, 401);

  /* Names for the keys on /creators/matches.html (signed-in only; the same public-safe names the deck shows). */
  if(path === 'match/names' && request.method === 'GET'){
    const want = new Set(String(url.searchParams.get('keys') || '').split(',').filter(validKey).slice(0, 100));
    const out = {};
    for(const x of await allCards(c, env, deps, now)) if(want.has(x.key)) out[x.key] = { name: x.name, kind: x.kind, place: [x.place, x.region].filter(Boolean).join(', '), photo: x.photo };
    return json({ names: out });
  }

  if(path === 'match/me' && request.method === 'GET'){
    const me = await resolveMe(c, claims);
    const user = await c.get('users/' + claims.uid).catch(() => null), tier = managedAITier(user || {}), al = allowances(tier);
    if(!me.key) return json({ linked: false, conflict: !!me.conflict, tier, allowances: al });
    const mine = await interests(c, me.key);
    const [likes, prio] = await Promise.all([remaining(env, 'match-like', claims.uid, tier), remaining(env, 'match-priority', claims.uid, tier, weekStart(now))]);
    return json({ linked: true, key: me.key, role: roleOf(me.key), tier, allowances: al, left: { likes: likes.left, priority: prio.left },
      waiting: { incoming: mine.incoming.length, mutual: mine.mutual.length } });
  }

  if(path === 'match/swipe' && request.method === 'POST'){
    let b; try{ b = await request.json(); }catch(_){ return json({ error: 'bad_request' }, 400); }
    const action = b && b.action, to = b && b.to;
    if(!['like', 'priority'].includes(action) || !validKey(to)) return json({ error: 'bad_request' }, 400);
    const me = await resolveMe(c, claims);
    if(!me.key) return json({ ok: false, error: 'not_linked', message: 'Join as a creator or list your property to send collab likes.' }, 403);
    if(!canLike(me.key, to)) return json({ ok: false, error: 'same_side' }, 400);
    const toUid = await ownerUid(c, to);
    if(env.DB){
      const blocked = await env.DB.prepare('SELECT 1 AS x FROM match_blocks WHERE (uid = ? AND key = ?) OR (uid = ? AND key = ?) LIMIT 1').bind(claims.uid, to, toUid || '-', me.key).first().catch(() => null);
      if(blocked) return json({ ok: false, error: 'unavailable' }, 409);
    }
    if(await c.get('matchInterest/' + pairId(me.key, to)).catch(() => null)) return json({ ok: true, already: true });
    const user = await c.get('users/' + claims.uid).catch(() => null), tier = managedAITier(user || {});
    const r = action === 'priority'
      ? await (deps.reserve || reserve)(env, { service: 'match-priority', uid: claims.uid, tier, provider: false, date: weekStart(now) })
      : await (deps.reserve || reserve)(env, { service: 'match-like', uid: claims.uid, tier, provider: false });
    if(!r.ok) return json({ ok: false, error: r.reason, limit: r.limit, upgrade: '/pricing.html#match-limits' }, 429);
    await c.create('matchInterest', pairId(me.key, to), { from: me.key, to, createdAt: new Date(now) });
    const mutual = !!(await c.get('matchInterest/' + pairId(to, me.key)).catch(() => null));
    const myName = ((await allCards(c, env, deps, now)).find((x) => x.key === me.key) || {}).name || (roleOf(me.key) === 'creator' ? 'A creator' : 'A property');
    if(mutual){
      const msg = (who) => ({ category: 'partner', tag: 'match-' + pairId(me.key, to).slice(-20), title: "It's a match! 🎉", body: 'You and ' + who + ' both want to collaborate. Your contact cards are now unlocked.', url: '/creators/matches.html' });
      if(toUid) await c.push(toUid, msg(myName)).catch(() => null);
      await c.push(claims.uid, msg('them')).catch(() => null);
    } else if(action === 'priority'){
      if(env.DB) await env.DB.prepare('INSERT OR IGNORE INTO match_priority (from_key, to_key, created) VALUES (?, ?, ?)').bind(me.key, to, now).run().catch(() => null);
      if(toUid) await c.push(toUid, { category: 'partner', tag: 'prio-' + pairId(me.key, to).slice(-20), title: '⭐ Priority collab like', body: myName + ' really wants to work with you. Swipe right to match.', url: '/creators/swipe.html' }).catch(() => null);
    }
    return json({ ok: true, mutual, left: r.left, action });
  }

  if(path === 'match/report' && request.method === 'POST'){
    let b; try{ b = await request.json(); }catch(_){ return json({ error: 'bad_request' }, 400); }
    const key = b && b.key, reason = String((b && b.reason) || '');
    if(!validKey(key) || !REPORT_REASONS.includes(reason)) return json({ error: 'bad_request' }, 400);
    if(!env.DB) return json({ error: 'not_configured' }, 501);
    const me = await resolveMe(c, claims).catch(() => ({ key: '' }));
    await env.DB.prepare('INSERT INTO match_blocks (uid, key, reason, note, by_key, created) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(uid, key) DO UPDATE SET reason = excluded.reason, note = excluded.note')
      .bind(claims.uid, key, reason, String((b && b.note) || '').replace(/\s+/g, ' ').slice(0, 300), me.key || '', now).run();
    return json({ ok: true, hidden: true, reviewed: reason !== 'block' });
  }

  return json({ error: 'not_found' }, 404);
}
