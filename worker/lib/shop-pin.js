/* GET /shop/pin/:pin -> { pin, city, state } so checkout can fill Town/city and State from the PIN code, the way
 * Flipkart, Amazon and Myntra do. Source: India Post's public PIN directory (api.postalpincode.in, free, no key).
 * That API sends no CORS header, so the browser cannot call it directly; this Worker relays it.
 * - Read-only, no buyer data stored or logged. Only the 6-digit PIN is sent upstream.
 * - Answers are edge-cached for 30 days (PIN codes almost never change), so repeat PINs never reach the Worker.
 * - 17 Dec 2026: India Post's API stopped answering the Worker (every PIN came back empty), so a second free source,
 *   Zippopotam (api.zippopotam.us, GeoNames data, no key), is tried when India Post gives nothing. It has no district,
 *   so its state is used, and a town name only when every post office on that PIN agrees on one.
 * - The state is only returned in our official spelling (india-states.js); anything unknown comes back empty and
 *   the buyer picks it by hand. Checkout only fills fields that are still empty. */
import { canonicalState } from './india-states.js';
import { json } from './http.js';

export const PIN_RE = /^[1-9]\d{5}$/;
const CACHE_S = 30 * 24 * 3600;

/* India Post answer -> { city, state } or null. Prefers a delivery post office; city is the district. */
export function parsePinLookup(data) {
  const r = Array.isArray(data) ? data[0] : null;
  const offices = r && r.Status === 'Success' && Array.isArray(r.PostOffice) ? r.PostOffice : [];
  if (!offices.length) return null;
  const po = offices.find((o) => o && o.DeliveryStatus === 'Delivery') || offices[0];
  const state = canonicalState(po.State) || canonicalState(po.Circle) || '';
  const city = String(po.District || po.Block || po.Name || '').replace(/[^\p{L}\p{M} .'()-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!state && !city) return null;
  return { city, state };
}

/* Zippopotam answer -> { city, state } or null. Office suffixes ("Almora Ho.", "Kasar Devi S.O") are dropped. */
const OFFICE = /\s+(?:g\.?\s?p\.?\s?o|h\.?\s?o|s\.?\s?o|b\.?\s?o|e\.?\s?d)\.?$/i;
const cleanPlace = (s) => String(s || '').replace(/[^\p{L}\p{M} .'()-]/gu, '').replace(/\s+/g, ' ').trim().replace(OFFICE, '').trim().slice(0, 60);
export function parseZippopotam(data) {
  const places = data && Array.isArray(data.places) ? data.places.filter((p) => p && typeof p === 'object') : [];
  if (!places.length) return null;
  const states = new Set(places.map((p) => canonicalState(p.state)).filter(Boolean));
  const names = new Set(places.map((p) => cleanPlace(p['place name'])));
  const state = states.size === 1 ? [...states][0] : '';
  const city = names.size === 1 ? [...names][0] : '';
  if (!state && !city) return null;
  return { city, state };
}

async function lookup(fetchImpl, url, parse) {
  const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const t = ctl ? setTimeout(() => ctl.abort(), 3000) : null;
  try {
    const r = await fetchImpl(url, { headers: { Accept: 'application/json' }, ...(ctl ? { signal: ctl.signal } : {}) });
    return r && r.ok ? parse(await r.json()) : null;
  } catch (_) { return null; } /* upstream down: try the next source, or the buyer types city and state as before */
  finally { if (t) clearTimeout(t); }
}

export async function handleShopPin(request, env, pin, deps = {}) {
  if (!PIN_RE.test(pin)) return json({ error: 'bad_pin' }, 400);
  const fetchImpl = deps.fetchImpl || fetch;
  const cache = deps.cache === undefined ? (typeof caches !== 'undefined' ? caches.default : null) : deps.cache;
  const key = new Request('https://roamwise-api.internal/shop/pin/' + pin);
  if (cache) { try { const hit = await cache.match(key); if (hit) return hit; } catch (_) { /* cache miss */ } }
  const found = (await lookup(fetchImpl, 'https://api.postalpincode.in/pincode/' + pin, parsePinLookup))
    || (await lookup(fetchImpl, 'https://api.zippopotam.us/in/' + pin, parseZippopotam));
  const res = json({ pin, city: (found && found.city) || '', state: (found && found.state) || '' });
  if (found) {
    res.headers.set('Cache-Control', 'public, max-age=' + CACHE_S);
    if (cache) { try { await cache.put(key, res.clone()); } catch (_) { /* best effort */ } }
  }
  return res;
}
