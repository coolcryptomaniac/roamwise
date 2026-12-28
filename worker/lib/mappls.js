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
  if (!res.ok) {
    let code = '', message = '';
    try { const e = (await res.json()).error || {}; code = e.code || ''; message = String(e.message || '').slice(0, 200); } catch {}
    return { ok: false, error: 'mappls_' + res.status + (code ? '_' + code : ''), detail: message };
  }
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

// Major Indian cities by their centre (no API call, no quota). Keys are lower-case names and common spellings.
const CITIES = {
  delhi: ['Delhi', 28.6139, 77.2090], 'new delhi': ['New Delhi', 28.6139, 77.2090], noida: ['Noida', 28.5355, 77.3910],
  gurgaon: ['Gurugram', 28.4595, 77.0266], gurugram: ['Gurugram', 28.4595, 77.0266], ghaziabad: ['Ghaziabad', 28.6692, 77.4538],
  faridabad: ['Faridabad', 28.4089, 77.3178], mumbai: ['Mumbai', 19.0760, 72.8777], bombay: ['Mumbai', 19.0760, 72.8777],
  pune: ['Pune', 18.5204, 73.8567], bengaluru: ['Bengaluru', 12.9716, 77.5946], bangalore: ['Bengaluru', 12.9716, 77.5946],
  hyderabad: ['Hyderabad', 17.3850, 78.4867], chennai: ['Chennai', 13.0827, 80.2707], kolkata: ['Kolkata', 22.5726, 88.3639],
  ahmedabad: ['Ahmedabad', 23.0225, 72.5714], jaipur: ['Jaipur', 26.9124, 75.7873], lucknow: ['Lucknow', 26.8467, 80.9462],
  chandigarh: ['Chandigarh', 30.7333, 76.7794], dehradun: ['Dehradun', 30.3165, 78.0322], haldwani: ['Haldwani', 29.2183, 79.5130],
  kathgodam: ['Kathgodam', 29.2668, 79.5463], nainital: ['Nainital', 29.3919, 79.4542], almora: ['Almora', 29.5971, 79.6591],
  rishikesh: ['Rishikesh', 30.0869, 78.2676], haridwar: ['Haridwar', 29.9457, 78.1642], shimla: ['Shimla', 31.1048, 77.1734],
  manali: ['Manali', 32.2432, 77.1892], dharamshala: ['Dharamshala', 32.2190, 76.3234], amritsar: ['Amritsar', 31.6340, 74.8723],
  ludhiana: ['Ludhiana', 30.9010, 75.8573], ambala: ['Ambala', 30.3782, 76.7767], meerut: ['Meerut', 28.9845, 77.7064],
  agra: ['Agra', 27.1767, 78.0081], kanpur: ['Kanpur', 26.4499, 80.3319], varanasi: ['Varanasi', 25.3176, 82.9739],
  bareilly: ['Bareilly', 28.3670, 79.4304], moradabad: ['Moradabad', 28.8386, 78.7733], indore: ['Indore', 22.7196, 75.8577],
  bhopal: ['Bhopal', 23.2599, 77.4126], patna: ['Patna', 25.5941, 85.1376], guwahati: ['Guwahati', 26.1445, 91.7362],
  siliguri: ['Siliguri', 26.7271, 88.3953], gangtok: ['Gangtok', 27.3389, 88.6065], leh: ['Leh', 34.1526, 77.5771],
  srinagar: ['Srinagar', 34.0837, 74.7973], jammu: ['Jammu', 32.7266, 74.8570], surat: ['Surat', 21.1702, 72.8311],
  nagpur: ['Nagpur', 21.1458, 79.0882], kochi: ['Kochi', 9.9312, 76.2673], goa: ['Goa (Panaji)', 15.4909, 73.8278]
};
const AREA = new Set(['locality', 'city', 'district', 'state']);
const norm = s => String(s || '').toLowerCase().replace(/,?\s*india$/, '').replace(/[^a-z\u0900-\u097f ]+/g, ' ').replace(/\s+/g, ' ').trim();
const title = s => String(s).trim().replace(/\s+/g, ' ').replace(/(^|\s)\S/g, c => c.toUpperCase());

/** A place name (city, town, village) -> {name, lat, lng}. Order: a coordinate, the built-in city list,
 *  the caller's own known places (opts.known: name -> {lat,lng}), then Mappls geocoding. */
export async function geocode(env, q, opts = {}, deps = {}) {
  const pt = parsePoint(q);
  if (pt) return { ok: true, place: { name: opts.label || 'your location', ...pt } };
  const text = String(q || '').trim().slice(0, 80), key = norm(text);
  if (key.length < 2) return { ok: false, error: 'bad_from' };
  const c = CITIES[key];
  if (c) return { ok: true, place: { name: c[0], lat: c[1], lng: c[2], source: 'roamwise' } };
  const k = opts.known && opts.known(key);
  if (k) return { ok: true, place: { name: k.name, region: k.region || '', lat: k.lat, lng: k.lng, source: 'roamwise' } };
  const r = await mappls(env, { path: '/v1/geocode?' + new URLSearchParams({ q: text + (/india/i.test(text) ? '' : ', India'), limit: '10' }), ip: opts.ip }, deps);
  if (!r.ok) return r;
  const items = (r.data.items || []).filter(x => x && x.location && (!x.address || !x.address.countryCode || x.address.countryCode === 'IN'));
  if (!items.length) return { ok: false, error: 'not_found', message: 'Could not find ' + text + '.' };
  const named = x => norm(x.name) === key;
  const inPlace = x => { const a = x.address || {}; return [a.locality, a.city, a.district].some(v => norm(v) === key); };
  // A town or area with this name first; then any place inside a town of this name; then the best match.
  const it = items.find(x => AREA.has(x.kind) && named(x)) || items.find(x => AREA.has(x.kind) && inPlace(x))
    || items.find(inPlace) || items.find(x => AREA.has(x.kind)) || items[0];
  const a = it.address || {};
  // Show the traveller's own words unless Mappls found a town or area by that very name (never "SBI ATM").
  const name = AREA.has(it.kind) && named(it) ? it.name : title(text);
  return { ok: true, place: { name, region: [a.district, a.state].filter(Boolean).join(', '), lat: it.location.lat, lng: it.location.lng, source: 'mappls' } };
}

export function crowKm(a, b) {
  const p = Math.PI / 180, x = Math.sin((b.lat - a.lat) * p / 2) ** 2 + Math.cos(a.lat * p) * Math.cos(b.lat * p) * Math.sin((b.lng - a.lng) * p / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(x));
}

/** Drive times by car from one point to many. Returns [{minutes, km}|null] in the order of `to`.
 *  Mappls answers a table of up to 9 cells with real routes (same as directions); bigger tables give free-flow
 *  approximations ("no bends, slopes or time of day") for points at most 500 km apart. opts.exact keeps every call
 *  at <= 9 cells so each time is a real route. */
export async function driveTimes(env, from, to, opts = {}, deps = {}) {
  const dest = to.slice(0, MAX_TO);
  if (!dest.length) return { ok: true, times: [] };
  if (opts.exact && dest.length > 9) {
    const parts = [];
    for (let i = 0; i < dest.length; i += 9) {
      const r = await driveTimes(env, from, dest.slice(i, i + 9), { ...opts, exact: false }, deps);
      if (!r.ok) return r;
      parts.push(...r.times);
    }
    return { ok: true, times: parts };
  }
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
