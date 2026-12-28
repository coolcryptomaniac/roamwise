/* Mappls World Platform (api.mappls.world) — road times and geocoding for RoamWise.
 *
 * Terms we follow (developers.mappls.world/docs/acceptable-use):
 *  - The secret key (MAPPLS_API_KEY, msk_…) lives only in this Worker; it is sent in X-Mappls-Key.
 *  - An answer is kept only as long as its own Cache-Control header allows, never longer, and never
 *    copied into our atlas or pages. Nothing here builds or improves another map or routing dataset.
 *  - Everything shown from these answers carries "© MAPPLS" linked to https://mappls.world (CREDIT).
 *  - Free plan: 60 requests a minute per key, 50,000 a month per project. DAILY_UNITS keeps us well inside it.
 */
export const MAPPLS_BASE = 'https://api.mappls.world';
export const CREDIT = { text: '© MAPPLS', url: 'https://mappls.world' };
const DAILY_UNITS = 1500;      // ~45,000 a month, under the 50,000 free quota
const IP_DAILY_UNITS = 80;     // one visitor cannot spend the day's budget
const MAX_TO = 200;

export function hasMappls(env) { return !!(env && typeof env.MAPPLS_API_KEY === 'string' && env.MAPPLS_API_KEY.startsWith('msk_')); }

/** Quota units a matrix costs, as Mappls counts them (docs/authentication): <=9 cells count per cell, larger tables 1 per 60 cells. */
export function matrixUnits(nFrom, nTo) {
  const cells = nFrom * nTo;
  return cells <= 9 ? cells : Math.ceil(cells / 60);
}

async function sha(s) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 40);
}

function today() { return new Date().toISOString().slice(0, 10); }

/** Reserve quota units in KV; false when the day's (or this visitor's) budget is spent. */
async function reserve(env, ip, units) {
  const kv = env.RW_KV;
  if (!kv) return true;
  const dayKey = 'mappls:units:' + today(), ipKey = 'mappls:ip:' + today() + ':' + (ip || 'none');
  const [day, mine] = await Promise.all([kv.get(dayKey), kv.get(ipKey)]);
  if ((+day || 0) + units > DAILY_UNITS || (+mine || 0) + units > IP_DAILY_UNITS) return false;
  await Promise.all([kv.put(dayKey, String((+day || 0) + units), { expirationTtl: 172800 }),
                     kv.put(ipKey, String((+mine || 0) + units), { expirationTtl: 172800 })]);
  return true;
}

/** One Mappls call with the edge cache honouring the answer's own Cache-Control (no-store is never kept). */
export async function mappls(env, { method = 'GET', path, body, units = 1, ip }, deps = {}) {
  if (!hasMappls(env)) return { ok: false, error: 'not_configured' };
  const doFetch = deps.fetch || fetch;
  const cache = deps.cache !== undefined ? deps.cache : (typeof caches !== 'undefined' ? caches.default : null);
  const payload = body ? JSON.stringify(body) : '';
  const cacheKey = new Request('https://mappls-cache.roamwise.internal/' + (await sha(method + path + payload)));
  if (cache) {
    const hit = await cache.match(cacheKey);
    if (hit) return { ok: true, data: await hit.json(), cached: true };
  }
  if (!(await reserve(env, ip, units))) return { ok: false, error: 'budget', message: 'Road times are busy today. Please try again tomorrow.' };
  let res;
  try {
    res = await doFetch(MAPPLS_BASE + path, { method, headers: { 'X-Mappls-Key': env.MAPPLS_API_KEY, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: payload || undefined });
  } catch { return { ok: false, error: 'unreachable' }; }
  if (res.status === 429) return { ok: false, error: 'rate_limited', message: 'Road times are busy right now. Try again in a minute.' };
  if (!res.ok) return { ok: false, error: 'mappls_' + res.status };
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { return { ok: false, error: 'bad_answer' }; }
  const cc = res.headers.get('Cache-Control') || '';
  if (cache && /max-age=\d+/.test(cc) && !/no-store|private/.test(cc)) {
    try { await cache.put(cacheKey, new Response(text, { headers: { 'Content-Type': 'application/json', 'Cache-Control': cc } })); } catch {}
  }
  return { ok: true, data };
}

export function parsePoint(s) {
  const m = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(String(s || ''));
  if (!m) return null;
  const lat = +m[1], lng = +m[2];
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

/** A place name (city, town) -> {name, lat, lng}, preferring India. */
export async function geocode(env, q, opts = {}, deps = {}) {
  const pt = parsePoint(q);
  if (pt) return { ok: true, place: { name: opts.label || 'your location', ...pt } };
  const text = String(q || '').trim().slice(0, 80);
  if (text.length < 2) return { ok: false, error: 'bad_from' };
  const r = await mappls(env, { path: '/v1/geocode?' + new URLSearchParams({ q: /india/i.test(text) ? text : text + ', India', limit: '5' }), ip: opts.ip }, deps);
  if (!r.ok) return r;
  const items = r.data.items || [], low = text.toLowerCase().replace(/,.*$/, '').trim();
  // A city or town, not a shop or market that shares its name ("Delhi" must not become "Dilli Haat").
  const AREA = /^(locality|city|town|village|district|state|region|admin|place)/i;
  const it = items.find(x => AREA.test(x.kind || '') && String(x.name || '').toLowerCase() === low)
    || items.find(x => AREA.test(x.kind || '')) || items.find(x => String(x.name || '').toLowerCase() === low) || items[0];
  if (!it || !it.location) return { ok: false, error: 'not_found', message: 'Could not find ' + text + '.' };
  const a = it.address || {};
  return { ok: true, place: { name: it.name || text, region: [a.district, a.state].filter(Boolean).join(', '), lat: it.location.lat, lng: it.location.lng } };
}

/** Drive times by car from one point to many. Returns [{minutes, km}|null] in the order of `to`. */
export async function driveTimes(env, from, to, opts = {}, deps = {}) {
  const dest = to.slice(0, MAX_TO);
  if (!dest.length) return { ok: true, times: [] };
  const r = await mappls(env, { method: 'POST', path: '/v1/matrix', ip: opts.ip, units: matrixUnits(1, dest.length),
    body: { origins: [{ lat: from.lat, lng: from.lng }], destinations: dest.map(p => ({ lat: p.lat, lng: p.lng })), profile: 'car' } }, deps);
  if (!r.ok) return r;
  const d = (r.data.durationsS || [])[0] || [], m = (r.data.distancesM || [])[0] || [];
  return { ok: true, times: dest.map((_, i) => (d[i] == null || m[i] == null) ? null : { minutes: Math.round(d[i] / 60), km: Math.round(m[i] / 100) / 10 }) };
}

export function hm(minutes) {
  if (minutes == null) return '';
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return h ? h + ' h' + (m ? ' ' + m + ' min' : '') : m + ' min';
}
