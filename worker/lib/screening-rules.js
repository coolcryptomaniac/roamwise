/* Rules for showing Lauh-Mukut on a big screen (a festival, a college, a cinema). No network here, so every rule is tested.
 * A licence is one code for one venue, one computer and one time window. Legal note: a public show in India needs a CBFC certificate or an
 * exemption from the Ministry of Information and Broadcasting (Cinematograph Act, section 9), so a licence cannot be made without naming one. */
export const SCREEN_RE = /^SC[A-HJKMNP-Z2-9]{12}$/;
export const PERMITS = Object.freeze({ cbfc: 'CBFC certificate', exemption: 'Exemption letter (Ministry of I&B)', abroad: 'Show outside India', private: 'Private check, no audience' });
export const DOORS_MS = 15 * 60000, TAIL_MS = 30 * 60000, MAX_WINDOW_MS = 14 * 86400000, SKEW_MS = 5 * 60000;
const tidy = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
export const screenCode = (v) => { const c = String(v == null ? '' : v).toUpperCase().replace(/[^A-Z0-9]/g, ''); return SCREEN_RE.test(c) ? c : ''; };
/* What the founder typed, checked. Returns { value } or { why }. */
export function licenceCheck(b, nowMs) {
  const venue = tidy(b.venue, 80), city = tidy(b.city, 60), contact = tidy(b.contact, 160).toLowerCase(), from = Date.parse(b.from), to = Date.parse(b.to), ref = tidy(b.permitRef, 80);
  if (venue.length < 3 || city.length < 2) return { why: 'Write the venue and the city.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(contact)) return { why: 'Write the email of the person who will run the show.' };
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from || to <= nowMs) return { why: 'The end must be after the start, and not in the past.' };
  if (to - from > MAX_WINDOW_MS) return { why: 'A licence can last 14 days at most. Make another for a longer run.' };
  if (!Object.prototype.hasOwnProperty.call(PERMITS, b.permit)) return { why: 'Choose the permission for this show.' };
  if ((b.permit === 'cbfc' || b.permit === 'exemption') && ref.length < 3) return { why: 'Write the certificate or letter number.' };
  return { value: { venue, city, contact, from: new Date(from).toISOString(), to: new Date(to).toISOString(), permit: b.permit, permitRef: ref, fee: tidy(b.fee, 60), active: true } };
}
/* off | test (before the doors: the first minutes only) | show | over */
export function screenMode(lic, nowMs) {
  if (!lic || lic.active !== true) return 'off';
  const from = Date.parse(lic.from) - DOORS_MS, to = Date.parse(lic.to) + TAIL_MS;
  return !Number.isFinite(from) || !Number.isFinite(to) || nowMs > to ? 'over' : nowMs < from ? 'test' : 'show';
}
/* The computer proves itself with a key that its browser made and can never hand out (WebCrypto, not extractable). */
const unb64 = (s) => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
export const publicKey = (k) => (k && k.kty === 'EC' && k.crv === 'P-256' && /^[\w-]{43}$/.test(k.x) && /^[\w-]{43}$/.test(k.y) ? { kty: 'EC', crv: 'P-256', x: k.x, y: k.y } : null);
export async function signedBy(jwk, text, sig, ts, nowMs) {
  if (!publicKey(jwk) || !/^[\w-]{86}$/.test(String(sig)) || !(Math.abs(nowMs - Number(ts)) < SKEW_MS)) return false;
  try { const key = await crypto.subtle.importKey('jwk', publicKey(jwk), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']); return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, unb64(sig), new TextEncoder().encode(text + '|' + ts)); } catch (_) { return false; }
}
/* Hardware protection that makes a screen recording come out empty works in Safari on a Mac (FairPlay). Other desktop browsers cannot promise it. */
export const isMacSafari = (ua) => /Macintosh/.test(ua) && /Version\/[\d.]+.*Safari\//.test(ua) && !/Chrome|Chromium|Edg|OPR|Firefox/.test(ua);
