/* GET /shop/pin/:pin -> { pin, city, state } so checkout can fill Town/city and State from the PIN code, the way
 * Flipkart, Amazon and Myntra do. Source: India Post's public PIN directory (api.postalpincode.in, free, no key).
 * That API sends no CORS header, so the browser cannot call it directly; this Worker relays it.
 * - Read-only, no buyer data stored or logged. Only the 6-digit PIN is sent upstream.
 * - Answers are edge-cached for 30 days (PIN codes almost never change), so repeat PINs never reach the Worker.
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

export async function handleShopPin(request, env, pin, deps = {}) {
  if (!PIN_RE.test(pin)) return json({ error: 'bad_pin' }, 400);
  const fetchImpl = deps.fetchImpl || fetch;
  const cache = deps.cache === undefined ? (typeof caches !== 'undefined' ? caches.default : null) : deps.cache;
  const key = new Request('https://roamwise-api.internal/shop/pin/' + pin);
  if (cache) { try { const hit = await cache.match(key); if (hit) return hit; } catch (_) { /* cache miss */ } }
  let found = null;
  try {
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const t = ctl ? setTimeout(() => ctl.abort(), 4000) : null;
    const r = await fetchImpl('https://api.postalpincode.in/pincode/' + pin, { headers: { Accept: 'application/json' }, ...(ctl ? { signal: ctl.signal } : {}) });
    if (t) clearTimeout(t);
    if (r && r.ok) found = parsePinLookup(await r.json());
  } catch (_) { /* upstream down: the buyer types city and state as before */ }
  const res = json({ pin, city: (found && found.city) || '', state: (found && found.state) || '' });
  if (found) {
    res.headers.set('Cache-Control', 'public, max-age=' + CACHE_S);
    if (cache) { try { await cache.put(key, res.clone()); } catch (_) { /* best effort */ } }
  }
  return res;
}
