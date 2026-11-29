/* ============================================================================
   LIVE CONDITIONS -> GET /live, GET /live/forecast
   ============================================================================
   GET /live?lat=&lon=&name=&district=&state=[&traffic=1]
     weather (MET Norway, cached 3 h per ~11 km cell), official disaster alerts that name the
     place's district/state (NDMA SACHET), nearby earthquakes (USGS), RoamWise road and temple
     advisories (data/conditions.json), and, for paid plans only, live traffic (TomTom, metered).
   GET /live/route?from=lat,lon&to=lat,lon   drive time with the live traffic delay (paid plans, TomTom).
   GET /live/nearby?lat=&lon=   nearest fuel, ATM, hospital and pharmacy within 25 km (paid plans, TomTom).
   All TomTom tools share one plan allowance and one app-wide daily cap (worker/lib/metered-services.js).
   GET /live/forecast?latitude=&longitude=&...   Open-Meteo-shaped answer built from MET Norway, so
     site code written for Open-Meteo works unchanged (Open-Meteo's free API is non-commercial only).
   Alerts are fetched by the hourly cron (refreshLiveAlerts) into ONE KV key: 24 writes a day.
   Weather and road data use the edge cache (free); only the traffic meter writes (D1).
   ========================================================================= */
import { json, CORS } from '../lib/http.js';
import { MET_UA, MET_CACHE_SECONDS, ESSENTIAL_CATEGORIES, routeSummary, nearbySummary, km, cell, metNow, metDays, dayFlags, openMeteoCompat, wmoLabel, parseSachetRss, parseUsgs, alertsFor, roadsFor, trafficSummary } from '../lib/live-core.js';
import { reserve, tierOf } from '../lib/metered-services.js';
import { verifyFirebaseIdToken } from '../lib/firebase-verify.js';
import { getServiceAccountAccessToken, parseServiceAccount } from '../lib/service-account.js';
import { getDoc } from '../lib/firestore-rest.js';

const ALERTS_KEY = 'live:alerts:v1';
const SITE = 'https://www.roamwise.co.in';

async function edge(key, seconds, build){
  const cache = typeof caches !== 'undefined' ? caches.default : null, req = new Request('https://live.roamwise.internal/' + key);
  if(cache){ const hit = await cache.match(req); if(hit) return hit.json(); }
  const value = await build();
  if(cache && value) await cache.put(req, new Response(JSON.stringify(value), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=' + seconds } }));
  return value;
}

export async function metForecast(c, fetcher){
  return edge('met/' + c.key, MET_CACHE_SECONDS, async () => {
    const r = await (fetcher || fetch)('https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=' + c.la + '&lon=' + c.lo, { headers: { 'User-Agent': MET_UA, Accept: 'application/json' } });
    if(!r.ok) throw new Error('met ' + r.status);
    return r.json();
  });
}

async function conditions(fetcher){
  return edge('conditions', 1800, async () => {
    const r = await (fetcher || fetch)(SITE + '/data/conditions.json', { cf: { cacheTtl: 1800 } });
    return r.ok ? r.json() : { advisories: [] };
  }).catch(() => ({ advisories: [] }));
}

/* Who is asking, and on which plan. Tier lookups are edge-cached for 10 minutes (no KV writes). */
async function whoIs(request, env, deps){
  const m = /^Bearer\s+(.+)$/i.exec(request.headers.get('authorization') || '');
  if(!m) return { uid: '', tier: 'anon' };
  let sa; try{ sa = parseServiceAccount(env); }catch(e){ return { uid: '', tier: 'anon' }; }
  let claims; try{ claims = await (deps.verify || verifyFirebaseIdToken)(m[1], sa.project_id); }catch(e){ return { uid: '', tier: 'anon' }; }
  const tier = await edge('tier/' + claims.uid, 600, async () => {
    const token = await (deps.token || getServiceAccountAccessToken)(env);
    const doc = await (deps.getDoc || getDoc)(env, token, sa.project_id, 'users/' + claims.uid);
    return { tier: tierOf(doc) };
  }).catch(() => ({ tier: 'free' }));
  return { uid: claims.uid, tier: tier.tier };
}

/* Paid-only TomTom call: plan allowance first (signed-out and free get none), then the edge cache, then the
   app-wide cap (only a real TomTom call counts against it). build() returns the payload or throws. */
async function gated(request, env, deps, cacheKey, ttl, build){
  if(!env.TOMTOM_KEY) return { status: 'off' };
  const who = await whoIs(request, env, deps);
  const cachedHit = typeof caches !== 'undefined' ? await caches.default.match(new Request('https://live.roamwise.internal/' + cacheKey)) : null;
  const r = await (deps.reserve || reserve)(env, { service: 'tomtom', uid: who.uid, tier: who.tier, provider: !cachedHit });
  if(!r.ok) return { status: r.reason === 'signin_required' ? 'signin' : r.reason === 'upgrade_required' ? 'upgrade' : r.reason === 'daily_limit' ? 'limit' : 'busy', tier: who.tier, limit: r.limit || 0 };
  const data = await edge(cacheKey, ttl, build).catch(() => null);
  if(!data) return { status: 'busy', tier: who.tier };
  return Object.assign({ status: 'ok', left: r.left, src: 'TomTom' }, data);
}
function tt(deps){ return deps.fetch || fetch; }

async function traffic(request, env, c, deps){
  return gated(request, env, deps, 'tt/' + c.key, 300, async () => {
    const d = 0.15, bbox = [c.lo - d, c.la - d, c.lo + d, c.la + d].map(x => x.toFixed(3)).join(',');
    const fields = '{incidents{properties{iconCategory,magnitudeOfDelay,events{description},from,to,roadNumbers,delay}}}';
    const res = await tt(deps)('https://api.tomtom.com/traffic/services/5/incidentDetails?key=' + encodeURIComponent(env.TOMTOM_KEY) + '&bbox=' + bbox + '&fields=' + encodeURIComponent(fields) + '&language=en-GB&timeValidityFilter=present');
    if(!res.ok) throw new Error('tomtom ' + res.status);
    return { incidents: trafficSummary(await res.json()) };
  });
}

/* GET /live/route?from=lat,lon&to=lat,lon : drive time now, with the live traffic delay. */
async function route(request, env, q, deps){
  const a = String(q.from || '').split(',').map(Number), b = String(q.to || '').split(',').map(Number);
  const ca = cell(a[0], a[1]), cb = cell(b[0], b[1]);
  if(!ca || !cb) return json({ error: 'bad_coordinates' }, 400);
  if(km(a[0], a[1], b[0], b[1]) > 1500) return json({ error: 'too_far', message: 'Drive times are for trips up to about 1,500 km.' }, 400);
  const out = await gated(request, env, deps, 'rt/' + ca.key + '/' + cb.key, 600, async () => {
    const res = await tt(deps)('https://api.tomtom.com/routing/1/calculateRoute/' + ca.la + ',' + ca.lo + ':' + cb.la + ',' + cb.lo + '/json?key=' + encodeURIComponent(env.TOMTOM_KEY) + '&traffic=true&travelMode=car&routeType=fastest&computeTravelTimeFor=all&routeRepresentation=summaryOnly');
    if(!res.ok) throw new Error('tomtom ' + res.status);
    return routeSummary(await res.json());
  });
  return json(out);
}

/* GET /live/nearby?lat=&lon= : nearest fuel, ATM, hospital and pharmacy within 25 km (cached a week). */
async function nearby(request, env, q, deps){
  const c = cell(num(q.lat), num(q.lon)); if(!c) return json({ error: 'bad_coordinates' }, 400);
  const out = await gated(request, env, deps, 'nb/' + c.key, 7 * 86400, async () => {
    const res = await tt(deps)('https://api.tomtom.com/search/2/nearbySearch/.json?key=' + encodeURIComponent(env.TOMTOM_KEY) + '&lat=' + c.la + '&lon=' + c.lo + '&radius=25000&limit=40&categorySet=' + ESSENTIAL_CATEGORIES + '&language=en-GB');
    if(!res.ok) throw new Error('tomtom ' + res.status);
    return { groups: nearbySummary(await res.json(), c.la, c.lo) };
  });
  return json(out);
}

function num(v){ const n = Number(v); return isFinite(n) ? n : NaN; }

export async function handleLive(request, env, ctx, deps){
  deps = deps || {};
  const url = new URL(request.url), q = Object.fromEntries(url.searchParams);
  const tail = url.pathname.replace(/\/+$/, '').split('/').pop();
  if(tail === 'route') return route(request, env, q, deps);
  if(tail === 'nearby') return nearby(request, env, q, deps);
  if(tail === 'forecast'){
    const c = cell(num(q.latitude), num(q.longitude)); if(!c) return json({ error: 'bad_coordinates' }, 400);
    try{
      const met = await metForecast(c, deps.fetch);
      return new Response(JSON.stringify(openMeteoCompat(met, c.la, c.lo, q)), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=1800', ...CORS } });
    }catch(e){ return json({ error: 'weather_unavailable' }, 502); }
  }
  const c = cell(num(q.lat), num(q.lon)); if(!c) return json({ error: 'bad_coordinates' }, 400);
  const place = { la: c.la, lo: c.lo, name: String(q.name || '').slice(0, 60), district: String(q.district || '').slice(0, 60), state: String(q.state || '').slice(0, 60) };
  const [met, snap, cond] = await Promise.all([
    metForecast(c, deps.fetch).catch(() => null),
    (env.RW_KV ? env.RW_KV.get(ALERTS_KEY, 'json') : Promise.resolve(null)).catch(() => null),
    conditions(deps.fetch)
  ]);
  const out = { at: new Date().toISOString(), cell: c.key, sources: { weather: 'MET Norway (CC BY 4.0)', alerts: 'NDMA SACHET, USGS', roads: 'RoamWise advisories' } };
  if(met){
    const now = metNow(met), days = metDays(met, c.la, c.lo, 5).map(d => Object.assign(d, { label: wmoLabel(d.code), flags: dayFlags(d) }));
    out.weather = { now: now && Object.assign(now, { label: wmoLabel(now.code) }), days, elevation: met.geometry && met.geometry.coordinates[2] };
  }else out.weather = null;
  out.alerts = Object.assign(alertsFor(snap, place), { checked: snap && snap.at || null });
  out.roads = roadsFor(cond, place);
  if(q.traffic === '1') out.traffic = await traffic(request, env, c, deps);
  const res = json(out);
  if(q.traffic !== '1') res.headers.set('Cache-Control', 'public, max-age=600');
  return res;
}

/* Hourly cron: official alerts + earthquakes into one KV value. */
export async function refreshLiveAlerts(env, deps){
  deps = deps || {};
  if(!env.RW_KV) return { ok: false, reason: 'no_kv' };
  const f = deps.fetch || fetch, now = Date.now();
  const [rss, usgs] = await Promise.all([
    f('https://sachet.ndma.gov.in/cap_public_website/rss/rss_india.xml', { headers: { 'User-Agent': MET_UA } }).then(r => r.ok ? r.text() : '').catch(() => ''),
    f('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson').then(r => r.ok ? r.json() : null).catch(() => null)
  ]);
  const prev = await env.RW_KV.get(ALERTS_KEY, 'json').catch(() => null);
  const snap = { at: new Date(now).toISOString(), sachet: rss ? parseSachetRss(rss, now, 24) : (prev && prev.sachet) || [], quakes: usgs ? parseUsgs(usgs, now, 72) : (prev && prev.quakes) || [] };
  await env.RW_KV.put(ALERTS_KEY, JSON.stringify(snap), { expirationTtl: 3 * 86400 });
  return { ok: true, sachet: snap.sachet.length, quakes: snap.quakes.length };
}
