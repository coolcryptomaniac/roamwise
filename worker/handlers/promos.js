/* ============================================================================
   worker/handlers/promos.js — GET /promos for the homepage Spotlight banner
   ============================================================================
   Reads Firestore config/promos (edited by admins at /admin/promos/), sanitises
   every slide and serves it from the edge cache for 5 minutes. At any traffic
   level that is at most one Firestore read per data centre per 5 minutes.
   Empty or missing config → {items:[]} and the page falls back to /data/promos.json.
   ========================================================================= */
import { json, cached } from '../lib/http.js';
import { getServiceAccountAccessToken, parseServiceAccount } from '../lib/service-account.js';
import { getDoc } from '../lib/firestore-rest.js';

const KINDS = new Set(['offer', 'join', 'shop', 'info', 'event', 'promo']);
const THEMES = new Set(['gold', 'teal', 'violet', 'rose', 'night']);
const clip = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const safeHref = (h) => { const s = String(h || '').trim(); return /^\/(?!\/)[^\s"'<>]{0,300}$/.test(s) || /^https:\/\/[^\s"'<>]{4,300}$/.test(s) ? s : ''; };
const safeImg = (h) => { const s = String(h || '').trim(); return /^\/(?!\/)[\w\-./%]{1,200}\.(webp|jpe?g|png|svg|avif)$/i.test(s) || /^https:\/\/[^\s"'<>]{4,300}\.(webp|jpe?g|png|avif)(\?[^\s"'<>]*)?$/i.test(s) ? s : ''; };
const day = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) ? d : '');

export function sanitisePromos(cfg) {
  const items = (Array.isArray(cfg && cfg.items) ? cfg.items : []).slice(0, 30).map((p, i) => {
    const href = safeHref(p && p.href), title = clip(p && p.title, 90);
    if (!href || !title || (p && p.enabled === false)) return null;
    const a = (p && p.audience) || {};
    return {
      id: clip(p.id || 'slide-' + (i + 1), 40).replace(/[^\w-]/g, '-'), kind: KINDS.has(p.kind) ? p.kind : 'promo', title, text: clip(p.text, 180), cta: clip(p.cta, 30) || 'Open', href,
      image: safeImg(p.image), badge: clip(p.badge, 24), theme: THEMES.has(p.theme) ? p.theme : 'gold', start: day(p.start), end: day(p.end),
      priority: Math.max(0, Math.min(100, Math.round(+p.priority || 0))), weight: Math.max(1, Math.min(10, Math.round(+p.weight || 1))),
      slot: p.slot === 'foot' ? 'foot' : 'top', ...(p.pinned === true ? { pinned: true } : {}),
      audience: { views: Array.isArray(a.views) ? a.views.map((v) => clip(v, 20)).slice(0, 6) : [], countries: Array.isArray(a.countries) ? a.countries.map((c) => String(c).trim().toUpperCase()).filter((c) => /^[A-Z]{2}$/.test(c)).slice(0, 50) : [], ...(typeof a.signedIn === 'boolean' ? { signedIn: a.signedIn } : {}) },
    };
  }).filter(Boolean);
  return { items, interval: Math.max(3, Math.min(15, Math.round(+(cfg && cfg.interval) || 6))), updatedAt: clip(cfg && cfg.updatedAt, 40) };
}

export async function handlePromos(request, env, ctx, loader) {
  if (request.method !== 'GET') return json({ error: 'method' }, 405);
  return cached(request, ctx, 300, async () => {
    let cfg = null;
    try {
      if (loader) cfg = await loader();
      else if (env.FIREBASE_SERVICE_ACCOUNT_JSON) { const sa = parseServiceAccount(env); cfg = await getDoc(env, await getServiceAccountAccessToken(env), sa.project_id, 'config/promos'); }
    } catch (_) { cfg = null; }
    return json(sanitisePromos(cfg || {}));
  });
}
