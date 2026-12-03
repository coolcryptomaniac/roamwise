/* ============================================================================
   worker/handlers/onboard-artist.js — public pages for artists who joined themselves
   ============================================================================
   GET /onboard/artists            public: cards for every live self-onboarded artist (10 min KV cache)
   GET /onboard/artist?s=<slug>    public: one artist's page data (works, bio, buyer link)

   Read-only. An artist appears here only when the automatic decision in onboard/core.mjs put the
   application at stage "live" and at least one photo was uploaded. Withdrawing, pausing or rejecting an
   application removes the page within the cache window. No email, payout, document or private number is
   ever returned (see onboard/artist-page.mjs). */
import { json } from '../lib/http.js';
import { realDeps, API } from '../lib/onboard-store.js';
import { publicArtist, artistCard } from '../../onboard/artist-page.mjs';

const MEDIA_BASE = API + '/media/p/';
const TTL_MS = 600000;
const err = (code, message, status = 400) => json({ error: code, message }, status);

export async function handleOnboardArtist(request, env, path, deps) {
  deps = deps || realDeps(env);
  if (request.method !== 'GET') return err('not_found', 'Not found.', 404);
  if (!deps.configured()) return err('not_configured', 'Self-onboarding is not switched on yet.', 501);
  const url = new URL(request.url);

  if (path === 'onboard/artists') {
    const hit = await deps.kvGet('onb:artists');
    if (hit && deps.now() - hit.at < TTL_MS) return json(hit.body);
    let rows;
    try { rows = await deps.query('onboarding', 'listedRole', 'artist', 300); } catch (_) { return err('unavailable', 'Artists could not load.', 503); }
    const body = { artists: rows.map((a) => publicArtist(a, MEDIA_BASE)).filter(Boolean).map(artistCard) };
    await deps.kvPut('onb:artists', { at: deps.now(), body });
    return json(body);
  }

  if (path === 'onboard/artist') {
    const slug = String(url.searchParams.get('s') || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 60);
    if (!slug) return err('bad_request', 'Missing artist.');
    let rows;
    try { rows = await deps.query('onboarding', 'slug', slug, 3); } catch (_) { return err('unavailable', 'This page could not load.', 503); }
    const page = rows.map((a) => publicArtist(a, MEDIA_BASE)).find(Boolean);
    return page ? json({ artist: page }) : err('not_found', 'This artist page is not available.', 404);
  }
  return err('not_found', 'Not found.', 404);
}
