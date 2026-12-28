/* Road times (Mappls) for travellers and Creator Circle reel briefs.
 *
 *  GET /road/times?from=<city | lat,lng>&to=lat,lng|lat,lng…   drive time and road km to up to 50 points
 *  GET /road/featured?from=<city>&hours=10                       featured villages reachable within N hours by road
 *  GET /creator/brief?city=<city>&hours=10                       ready reel briefs for a Creator Circle city
 *
 * Every answer carries credit {text:'© MAPPLS', url} and must be shown beside the times (Mappls terms).
 * Nothing is stored beyond the cache life Mappls allows; see lib/mappls.js.
 */
import { hasMappls, geocode, driveTimes, parsePoint, hm, crowKm, CREDIT } from '../lib/mappls.js';

const SITE = 'https://roamwise.co.in';
const THEME_HOOK = {
  trek: 'the trail starts here', temple: 'the temple everyone talks about', monastery: 'a monastery older than most cities',
  wildlife: 'where the wild things still are', culture: 'a village that still lives its own way', food: 'what this valley grows',
  lake: 'a lake most people never reach', peak: 'the view that stops you', river: 'the river valley weekend', heritage: 'a place with a story',
  border: 'the last village on the road', springs: 'hot springs in the cold', snow: 'snow within a weekend', stars: 'the darkest skies in India',
  adventure: 'the jump you have been putting off'
};

function cors(request) {
  // Public, rate-limited lookups: the website, roamwise.tech and the Android app (capacitor/localhost origin) all call them.
  return { 'Access-Control-Allow-Origin': '*' };
}
function json(request, body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...cors(request) } });
}

let FEATURED = null;
async function featured(deps) {
  const src = deps.fetch || fetch;
  if (FEATURED && FEATURED.src === src && Date.now() - FEATURED.t < 3600000) return FEATURED.rows;
  const r = await (deps.fetch || fetch)(SITE + '/itinerary-library/villages/featured.json', { cf: { cacheTtl: 86400, cacheEverything: true } });
  if (!r.ok) throw new Error('featured_unavailable');
  const rows = ((await r.json()).villages || []).filter(v => typeof v.la === 'number' && typeof v.lo === 'number');
  if (rows.length) FEATURED = { t: Date.now(), rows, src };
  return rows;
}


const REGIONS = ['kumaon', 'garhwal', 'himachal', 'northeast', 'ladakh'];
let ATLAS = null;
/** name -> {name, region, lat, lng} for atlas villages (best-known first), from the site's own data. */
async function atlas(deps) {
  const src = deps.fetch || fetch;
  if (ATLAS && ATLAS.src === src && Date.now() - ATLAS.t < 3600000) return ATLAS.map;
  const map = new Map();
  const rows = await Promise.all(REGIONS.map(r => (deps.fetch || fetch)(SITE + '/itinerary-library/villages/mcp/' + r + '.json', { cf: { cacheTtl: 86400, cacheEverything: true } })
    .then(x => x.ok ? x.json() : { villages: [] }).catch(() => ({ villages: [] }))));
  for (const d of rows) for (const v of (d.villages || []).slice().sort((a, b) => (b.s || 0) - (a.s || 0))) {
    const k = String(v.n || '').toLowerCase().trim();
    if (k && !map.has(k) && typeof v.la === 'number') map.set(k, { name: v.n, region: v.d || '', lat: v.la, lng: v.lo });
  }
  if (map.size) ATLAS = { t: Date.now(), map, src };  // never keep an empty list from a failed load
  return map;
}
async function knownPlaces(deps) { try { const m = await atlas(deps); return key => m.get(key); } catch { return null; } }

function ip(request) { return request.headers.get('CF-Connecting-IP') || ''; }

export async function reachable(env, from, hours, deps = {}, ipAddr = '') {
  const place = await geocode(env, from, { ip: ipAddr, known: await knownPlaces(deps) }, deps);
  if (!place.ok) return place;
  const max = Math.max(1, Math.min(24, hours || 10)) * 60;
  // 1. Straight-line shortlist: hill roads average well under 55 km/h, and Mappls' fast table stops at 500 km.
  const reach = Math.min(500, (max / 60) * 55);
  const rows = (await featured(deps)).map(v => ({ v, crow: crowKm(place.place, { lat: v.la, lng: v.lo }) }))
    .filter(x => x.crow <= reach).sort((a, b) => a.crow - b.crow).slice(0, 120);
  if (!rows.length) return { ok: true, from: place.place, hours: max / 60, villages: [], credit: CREDIT };
  // 2. One fast table (free-flow estimate) to rank them; 3. real routes (<= 9 cells per call) for the best 8.
  const quick = rows.length > 9 ? await driveTimes(env, place.place, rows.map(x => ({ lat: x.v.la, lng: x.v.lo })), { ip: ipAddr }, deps) : null;
  if (quick && !quick.ok) return quick;
  const ranked = rows.map((x, i) => ({ ...x, est: quick ? quick.times[i] : null }))
    .filter(x => !quick || (x.est && x.est.minutes <= max * 1.15)).sort((a, b) => (a.est ? a.est.minutes : a.crow) - (b.est ? b.est.minutes : b.crow)).slice(0, 8);
  const exact = await driveTimes(env, place.place, ranked.map(x => ({ lat: x.v.la, lng: x.v.lo })), { ip: ipAddr, exact: true }, deps);
  if (!exact.ok) return exact;
  const villages = ranked.map((x, i) => ({ id: x.v.id, name: x.v.n, district: x.v.d, region: x.v.r, themes: x.v.themes, known_for: x.v.why,
      url: SITE + '/villages/go.html?id=' + x.v.id, road: exact.times[i] && { ...exact.times[i], text: hm(exact.times[i].minutes) } }))
    .filter(v => v.road && v.road.minutes <= max).sort((a, b) => a.road.minutes - b.road.minutes);
  return { ok: true, from: place.place, hours: max / 60, villages, credit: CREDIT };
}

/** Reel briefs: one per village, built only from the featured note and the live road time. */
export function briefs(r, code) {
  return r.villages.slice(0, 8).map(v => {
    const theme = (v.themes || [])[0];
    const hook = `${r.from.name} to ${v.name} in ${v.road.text}: ${THEME_HOOK[theme] || 'a weekend worth the drive'}.`;
    return {
      village: v.name, district: v.district, road: v.road.text + ' by road (' + v.road.km + ' km)', known_for: v.known_for,
      hook,
      shots: ['0-2 s: the hook on screen over the first view of the road or the village', `2-8 s: what ${v.name} is known for: ${v.known_for}`,
              '8-15 s: the stay, the food or the people, filmed only with their permission', '15-20 s: how to get there and the best months; end on your code'],
      caption: `${r.from.name} → ${v.name} · ${v.road.text} by road. ${v.known_for} Plan it on RoamWise${code ? ' (code ' + code + ')' : ''}. #RoamWise #Collaboration`,
      note: 'Road time from Mappls; check the road before you go. Label the post #Collaboration or #Ad.', page: v.url
    };
  });
}

export async function handleRoad(request, env, path, deps = {}) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors(request), 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Max-Age': '86400' } });
  if (request.method !== 'GET') return json(request, { ok: false, error: 'method' }, 405);
  if (!hasMappls(env)) return json(request, { ok: false, error: 'not_configured', message: 'Road times are not switched on yet.' }, 503);
  const q = new URL(request.url).searchParams;
  try {
    if (path === 'road/times') {
      const raw = String(q.get('to') || '');
      let to = raw.split('|').map(parsePoint).filter(Boolean).slice(0, 50), toPlace = null;
      if (!to.length && raw.trim().length >= 2) {  // one place name, e.g. to=Kausani
        const g = await geocode(env, raw, { ip: ip(request), known: await knownPlaces(deps) }, deps);
        if (!g.ok) return json(request, g, g.error === 'budget' ? 429 : 400);
        toPlace = g.place; to = [{ lat: g.place.lat, lng: g.place.lng }];
      }
      if (!to.length) return json(request, { ok: false, error: 'bad_to', message: 'to must be a place name or lat,lng points separated by |' }, 400);
      const place = await geocode(env, q.get('from'), { ip: ip(request), known: await knownPlaces(deps) }, deps);
      if (!place.ok) return json(request, place, place.error === 'budget' ? 429 : 400);
      const t = await driveTimes(env, place.place, to, { ip: ip(request) }, deps);
      if (!t.ok) return json(request, t, t.error === 'budget' || t.error === 'rate_limited' ? 429 : 502);
      return json(request, { ok: true, from: place.place, ...(toPlace ? { to: toPlace } : {}), times: t.times.map(x => x && { ...x, text: hm(x.minutes) }), credit: CREDIT });
    }
    const hours = Number(q.get('hours') || 10);
    if (path === 'road/featured') {
      const r = await reachable(env, q.get('from'), hours, deps, ip(request));
      return json(request, r, r.ok ? 200 : (r.error === 'budget' ? 429 : 400));
    }
    if (path === 'creator/brief') {
      const r = await reachable(env, q.get('city'), hours, deps, ip(request));
      if (!r.ok) return json(request, r, r.error === 'budget' ? 429 : 400);
      const code = /^[A-Z0-9]{3,16}$/.test(q.get('code') || '') ? q.get('code') : '';
      return json(request, { ok: true, city: r.from, hours: r.hours, briefs: briefs(r, code), credit: r.credit });
    }
  } catch { return json(request, { ok: false, error: 'unavailable', message: 'Road times could not be loaded right now.' }, 503); }
  return json(request, { ok: false, error: 'not_found' }, 404);
}
