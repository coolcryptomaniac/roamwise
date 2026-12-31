/* ============================================================================
   worker/handlers/screening.js — the media shop's screening room (catalogue: lib/screening-catalogue.js)
   ============================================================================
   GET  /screen/catalogue           public: films (coming soon / ready), rental price, subscriber perk
   POST /screen/pass                { id, kind: 'film'|'song' } signed-in subscriber (any paid plan) → 3-hour stream link
   GET  /screen/stream/<film|song>/<id>?t=<signed>  plays the private file from R2 (MEDIA) with Range support;
                                                   inline only (no download disposition), never cached publicly
   Renters get their stream link from the music store order status (music-order.js, kind 'watch') for 48 hours.
   Links are signed with WALLET_LINK_SECRET (purpose 'screen') and expire after 3 hours; the page asks for a new one.
   ========================================================================= */
import { json, CORS } from '../lib/http.js';
import { signLink, verifyLink } from '../lib/wallet-core.js';
import { planOf } from '../lib/plan-of.js';
import { SCREENINGS, screeningById, RENT_HOURS } from '../lib/screening-catalogue.js';
import { MUSIC_CATALOGUE } from '../lib/music-catalogue.js';

const API = 'https://roamwise-api.founder-f53.workers.dev';
const LINK_MS = 3 * 3600 * 1000;
const keyFor = (kind, id) => (kind === 'film' ? 'films/' + id + '.mp4' : 'stream/tracks/' + id + '.mp3');
const known = (kind, id) => (kind === 'film' ? !!screeningById(id) : MUSIC_CATALOGUE.releases.some((r) => r.id === id));
const paidTier = (t) => !!t && t !== 'free' && t !== 'anon';

export async function streamUrl(env, kind, id, nowMs = Date.now(), ms = LINK_MS) {
  if (!env.WALLET_LINK_SECRET) return null;
  return API + '/screen/stream/' + kind + '/' + encodeURIComponent(id) + '?t=' + await signLink(env.WALLET_LINK_SECRET, 'screen', kind + ':' + id, nowMs + ms);
}

async function ready(env, kind, id) {
  if (!env.MEDIA) return false;
  try { return !!(await env.MEDIA.head(keyFor(kind, id))); } catch (_) { return false; }
}

/* Byte ranges so players can seek and phones load a little at a time. */
export function parseRange(h, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(h || ''));
  if (!m || (m[1] === '' && m[2] === '')) return null;
  let start, end;
  if (m[1] === '') { start = Math.max(0, size - Number(m[2])); end = size - 1; } else { start = Number(m[1]); end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1); }
  return start <= end && start < size ? { offset: start, length: end - start + 1 } : 'bad';
}

export async function handleScreening(request, env, path, nowMs = Date.now(), deps = {}) {
  if (path === 'screen/catalogue' && request.method === 'GET') {
    const films = await Promise.all(SCREENINGS.map(async (s) => ({ id: s.id, title: s.title, tagline: s.tagline, poster: s.poster, language: s.language,
      rentPaise: s.rentPaise, rentHours: RENT_HOURS, ready: await ready(env, 'film', s.id) })));
    return new Response(JSON.stringify({ films, subscriberPerk: 'Every film in the screening room and every song in full quality, included with any RoamWise plan. Lauh-Mukut is sold separately.' }), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=120', ...CORS } });
  }
  if (path === 'screen/pass' && request.method === 'POST') {
    let b = {}; try { b = JSON.parse((await request.text()).slice(0, 500) || '{}'); } catch (_) { return json({ error: 'bad_request' }, 400); }
    const kind = b.kind === 'song' ? 'song' : 'film', id = String(b.id || '').slice(0, 40);
    if (!known(kind, id)) return json({ error: 'not_found', message: 'That title is not available.' }, 404);
    const who = await (deps.planOf || planOf)(request, env);
    if (!who.uid) return json({ error: 'unauthorized', message: 'Sign in to watch.' }, 401);
    if (!paidTier(who.tier)) return json({ error: 'subscribers_only', message: kind === 'film' ? 'Rent it for ' + RENT_HOURS + ' hours, or watch free with any RoamWise plan.' : 'Full-quality streaming is included with any RoamWise plan.' }, 402);
    if (!(await ready(env, kind, id))) return json({ error: 'coming_soon', message: 'Coming soon. We will tell you when it is ready.' }, 409);
    const url = await streamUrl(env, kind, id, nowMs);
    return url ? json({ ok: true, url, expiresInSec: LINK_MS / 1000 }) : json({ error: 'not_configured' }, 501);
  }
  const m = /^screen\/stream\/(film|song)\/([^/]+)$/.exec(path);
  if (m && (request.method === 'GET' || request.method === 'HEAD')) {
    const kind = m[1], id = decodeURIComponent(m[2]);
    const t = new URL(request.url).searchParams.get('t');
    if (!known(kind, id) || !(await verifyLink(env.WALLET_LINK_SECRET, 'screen', kind + ':' + id, t, nowMs))) return json({ error: 'link_expired', message: 'This link has expired. Go back and press play again.' }, 403);
    if (!env.MEDIA) return json({ error: 'not_configured' }, 501);
    const head = await env.MEDIA.head(keyFor(kind, id)).catch(() => null);
    if (!head) return json({ error: 'coming_soon' }, 404);
    const size = head.size, type = kind === 'film' ? 'video/mp4' : 'audio/mpeg';
    const base = { 'content-type': type, 'accept-ranges': 'bytes', 'cache-control': 'private, no-store', 'content-disposition': 'inline', 'x-content-type-options': 'nosniff', ...CORS };
    const r = parseRange(request.headers.get('range'), size);
    if (r === 'bad') return new Response(null, { status: 416, headers: { ...base, 'content-range': 'bytes */' + size } });
    if (request.method === 'HEAD') return new Response(null, { status: 200, headers: { ...base, 'content-length': String(size) } });
    const obj = await env.MEDIA.get(keyFor(kind, id), r ? { range: r } : undefined);
    if (!obj) return json({ error: 'coming_soon' }, 404);
    return r ? new Response(obj.body, { status: 206, headers: { ...base, 'content-length': String(r.length), 'content-range': 'bytes ' + r.offset + '-' + (r.offset + r.length - 1) + '/' + size } })
      : new Response(obj.body, { status: 200, headers: { ...base, 'content-length': String(size) } });
  }
  return json({ error: 'not_found' }, 404);
}
