/* worker/handlers/near-push.js — "Suggestions near me" (opt-in) and the daily "near you" picks.

   POST /push/near   Bearer <Firebase ID token>
     {la, lo}   save the person's COARSE location (rounded to 0.1 degree, about 10 km) for their picks
     {off:true} forget it (row deleted)
   The app sends this only after the person switched on "Suggestions near me" and at most every few hours,
   and only when they have moved. No exact location is ever stored or logged.

   runNearPush(env) — daily at 11:00 IST from the '30 5 * * *' cron. For each opted-in person who is due under
   their plan (tier-matrix.js nearbyPicks: Free 1 a week ... Elite/Founder 4): read their profile once, pick one
   thing near them (a village, its ready itinerary, a RoamWise partner stay, or, with the Offers switch on and
   at most weekly, a shop drop or member offer) and push it. Paid plans' village picks carry a live drive time
   from TomTom, charged to their own liveTravel allowance and the app-wide free cap. Cost: FCM free; per person
   one Firestore read and one D1 write; capped at NEAR_PUSH_DAILY_CAP (default 300) people a day.
   Switch: NEAR_PUSH_ENABLED = "false" stops sending (saving locations keeps working). */
import { json } from '../lib/http.js';
import { verifyFirebaseIdToken } from '../lib/firebase-verify.js';
import { parseServiceAccount } from '../lib/service-account.js';
import { managedAITier } from '../lib/ai-entitlements.js';
import { reserve } from '../lib/metered-services.js';
import { routeSummary } from '../lib/live-core.js';
import { pushToUid, pushDeps } from '../lib/push-notify.js';
import { coarse, validPoint, isDue, weekKey, nearestVillages, nearestStay, activePromos, choose, compose, seenAfter } from '../lib/near-core.js';

const SITE = 'https://www.roamwise.co.in';
const DAY = 86400000;
let INDEX = null, INDEX_AT = 0;

async function siteJson(path, fetcher){
  const r = await (fetcher || fetch)(SITE + path, { cf: { cacheTtl: 21600, cacheEverything: true } });
  if(!r.ok) throw new Error('fetch ' + path + ' ' + r.status);
  return r.json();
}

export async function handleNearPush(request, env, deps = {}){
  if(request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  if(!env.DB) return json({ error: 'not_configured' }, 501);
  const m = /^Bearer\s+(.+)$/i.exec(request.headers.get('authorization') || '');
  if(!m) return json({ error: 'signin_required' }, 401);
  let uid;
  try{ uid = (await (deps.verify || verifyFirebaseIdToken)(m[1], parseServiceAccount(env).project_id)).uid; }
  catch(_){ return json({ error: 'signin_required' }, 401); }
  let b; try{ b = await request.json(); }catch(_){ return json({ error: 'bad_request' }, 400); }
  if(b && b.off === true){ await env.DB.prepare('DELETE FROM push_near WHERE uid = ?').bind(uid).run(); return json({ ok: true, near: false }); }
  const la = coarse(b && b.la), lo = coarse(b && b.lo), now = deps.now || Date.now();
  if(!validPoint(la, lo)) return json({ ok: false, error: 'outside_india', message: 'Near-you picks cover India for now.' }, 422);
  const old = await env.DB.prepare('SELECT la, lo, updated FROM push_near WHERE uid = ?').bind(uid).first();
  if(old && old.la === la && old.lo === lo && now - old.updated < 6 * 3600e3) return json({ ok: true, near: true, unchanged: true });
  await env.DB.prepare('INSERT INTO push_near (uid, la, lo, updated) VALUES (?, ?, ?, ?) ON CONFLICT(uid) DO UPDATE SET la = excluded.la, lo = excluded.lo, updated = excluded.updated')
    .bind(uid, la, lo, now).run();
  return json({ ok: true, near: true });
}

async function driveFor(env, uid, tier, row, v, deps){
  if(!env.TOMTOM_KEY || tier === 'free' || !v) return null;
  const r = await (deps.reserve || reserve)(env, { service: 'tomtom', uid, tier });
  if(!r.ok) return null;
  try{
    const res = await (deps.fetch || fetch)('https://api.tomtom.com/routing/1/calculateRoute/' + row.la + ',' + row.lo + ':' + v.la + ',' + v.lo + '/json?key=' + encodeURIComponent(env.TOMTOM_KEY) + '&traffic=true&travelMode=car&routeType=fastest&computeTravelTimeFor=all');
    return res.ok ? routeSummary(await res.json()) : null;
  }catch(_){ return null; }
}

export async function runNearPush(env, opts = {}){
  const deps = opts.deps || {}, now = opts.now || Date.now();
  const out = { checked: 0, due: 0, sent: 0, skipped: 0, removed: 0 };
  if(String(env.NEAR_PUSH_ENABLED || 'true') === 'false' || !env.DB) return { ...out, off: true };
  if(!deps.user && !env.FIREBASE_SERVICE_ACCOUNT_JSON) return { ...out, off: true };
  const cap = Math.max(0, Math.min(2000, Number(env.NEAR_PUSH_DAILY_CAP) || 300));
  const rows = ((await env.DB.prepare('SELECT * FROM push_near WHERE updated > ? AND last_sent < ? ORDER BY last_sent ASC LIMIT ?')
    .bind(now - 14 * DAY, now - DAY + 3600e3, cap).all()).results) || [];
  if(!rows.length) return out;
  if(!INDEX || now - INDEX_AT > 6 * 3600e3){ INDEX = await (deps.index ? deps.index() : siteJson('/itinerary-library/villages/near-index.json', deps.fetch)); INDEX_AT = now; }
  const stays = deps.stays ? await deps.stays() : ((env.RW_KV && await env.RW_KV.get('stayindex', 'json').catch(() => null)) || []);
  const promos = activePromos(deps.promos ? await deps.promos() : await siteJson('/data/promos.json', deps.fetch).catch(() => ({})), now);
  const pd = deps.push ? null : pushDeps(env);
  for(const row of rows){
    out.checked++;
    const doc = await (deps.user || pd.user)(row.uid).catch(() => undefined);
    if(doc === null){ await env.DB.prepare('DELETE FROM push_near WHERE uid = ?').bind(row.uid).run(); out.removed++; continue; }
    if(!doc){ out.skipped++; continue; }
    const tier = managedAITier(doc);
    if(!isDue(row, tier, now)){ out.skipped++; continue; }
    out.due++;
    const villages = nearestVillages(INDEX, row.la, row.lo, { max: 3, seen: String(row.seen || '').split(',') });
    const pick = choose({ prefs: doc.notificationPrefs || {}, row, villages, stay: nearestStay(stays, row.la, row.lo), promos, nowMs: now });
    if(!pick){ out.skipped++; continue; }
    const drive = pick.kind === 'village' || pick.kind === 'itinerary' ? await driveFor(env, row.uid, tier, row, pick.village, deps) : null;
    const msg = compose(pick, drive);
    const r = deps.push ? await deps.push(row.uid, msg, doc) : await pushToUid(env, row.uid, msg, { ...pd, user: async () => doc });
    if(!r || !r.sent){ out.skipped++; continue; }
    const wk = weekKey(now), n = row.week === wk ? (Number(row.week_n) || 0) + 1 : 1;
    await env.DB.prepare('UPDATE push_near SET last_sent = ?, week = ?, week_n = ?, last_kind = ?, last_offer = ?, seen = ? WHERE uid = ?')
      .bind(now, wk, n, pick.kind, pick.kind === 'offer' ? now : (Number(row.last_offer) || 0), seenAfter(row, pick), row.uid).run();
    out.sent++;
  }
  return out;
}
