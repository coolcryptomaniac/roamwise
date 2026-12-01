/* ============================================================================
   worker/handlers/aff.js — partner (affiliate) offer counters and switches
   ============================================================================
   POST /aff/event   {o, p, k, c}   public: count one view or click (rate limited)
   GET  /aff/config                 public: {off:[...]} placements/offers switched off (edge cached 5 min)
   POST /aff/config  {off:[...]}    admin: change the switches
   GET  /aff/stats?days=30          admin: daily totals for /admin/affiliates/

   What is stored: a daily total per offer, placement, kind ('view'|'click') and
   optional campaign label, in D1 table aff_events (migration 0011). No account
   id, no IP, no device id, no question text. The offer list itself lives in
   data/partner-offers.json; OFFER_IDS below must list every id in that file
   (tests/partner-offers.test.js checks it) so unknown ids are never stored.

   Bounds: per-IP limiter plus a global daily cap, so a flood cannot grow the
   table or use up the D1 write allowance. Counting is best-effort: if D1 is
   missing or the cap is reached the caller still gets {ok:true}, because the
   visitor's click must never fail on our bookkeeping.
   Named exports only (see lib/http.js). */
import { json, CORS } from '../lib/http.js';
import { overLimit, clientIp } from '../lib/rate-limit.js';
import { parseServiceAccount } from '../lib/service-account.js';
import { requireAdmin } from './push.js';

export const OFFER_IDS = new Set(['videogen', 'safetywing', 'airalo', 'elevenlabs', 'descript', 'zoho', 'hostinger', 'travelpayouts', 'getyourguide', 'booking', 'agoda', 'easemytrip', 'klook', '12go', 'cuelinks', 'earnkaro', 'amazon-in', 'flipkart']);
export const PLACEMENTS = new Set(['spotlight', 'tusk', 'inline', 'email', 'push', 'social', 'direct']);
const KINDS = new Set(['view', 'click']);
const CONFIG_KEY = 'rw-aff-config';
const DAILY_CAP = 20000;

export function istDay(ms){ return new Date((ms == null ? Date.now() : ms) + 19800000).toISOString().slice(0, 10); }
export function cleanCampaign(v){
  return String(v == null ? '' : v).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
}
/* Accepts only known offers, placements and kinds; returns null for anything else. */
export function cleanEvent(body){
  if(!body || typeof body !== 'object') return null;
  const offer = String(body.o || '').toLowerCase(), placement = String(body.p || ''), kind = String(body.k || '');
  if(!OFFER_IDS.has(offer) || !PLACEMENTS.has(placement) || !KINDS.has(kind)) return null;
  return { offer, placement, kind, campaign: cleanCampaign(body.c) };
}
export function cleanOff(list){
  const out = [];
  for(const v of Array.isArray(list) ? list : []){
    const s = String(v);
    const ok = s === 'all' || PLACEMENTS.has(s) || (s.startsWith('offer:') && OFFER_IDS.has(s.slice(6)));
    if(ok && !out.includes(s)) out.push(s);
  }
  return out.slice(0, 40);
}

async function admin(request, env, deps){
  if(deps && deps.requireAdmin) return deps.requireAdmin(request);
  return requireAdmin(request, env, parseServiceAccount(env).project_id);
}

export async function handleAff(request, env, path, ctx, deps){
  deps = deps || {};
  const method = request.method;

  if(path === 'aff/event' && method === 'POST'){
    /* sendBeacon posts text/plain (no CORS preflight); fetch may post JSON. Both carry the same JSON text. */
    let body = null;
    try{ const t = await request.text(); body = t.length <= 400 ? JSON.parse(t) : null; }catch(_){ body = null; }
    const ev = cleanEvent(body);
    if(!ev) return json({ ok: false, error: 'bad_event' }, 400);
    if(await overLimit('aff-ip', clientIp(request), 60, 600, deps.cache)) return json({ ok: true, counted: false });
    if(await overLimit('aff-day', 'all', DAILY_CAP, 86400, deps.cache)) return json({ ok: true, counted: false });
    if(!env || !env.DB) return json({ ok: true, counted: false });
    try{
      await env.DB.prepare('INSERT INTO aff_events (day, offer, placement, kind, campaign, n) VALUES (?, ?, ?, ?, ?, 1) ON CONFLICT(day, offer, placement, kind, campaign) DO UPDATE SET n = n + 1')
        .bind(istDay(deps.now), ev.offer, ev.placement, ev.kind, ev.campaign).run();
      return json({ ok: true, counted: true });
    }catch(_){ return json({ ok: true, counted: false }); }
  }

  if(path === 'aff/config' && method === 'GET'){
    let off = [];
    try{ const raw = env && env.RW_KV ? await env.RW_KV.get(CONFIG_KEY) : null; off = cleanOff(raw ? JSON.parse(raw).off : []); }catch(_){ off = []; }
    return new Response(JSON.stringify({ off }), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300', ...CORS } });
  }

  if(path === 'aff/config' && method === 'POST'){
    const auth = await admin(request, env, deps);
    if(auth.error) return auth.error;
    let body;
    try{ body = await request.json(); }catch(_){ return json({ ok: false, error: 'bad_json' }, 400); }
    if(!env || !env.RW_KV) return json({ ok: false, error: 'not_configured' }, 503);
    const off = cleanOff(body && body.off);
    await env.RW_KV.put(CONFIG_KEY, JSON.stringify({ off, at: new Date(deps.now || Date.now()).toISOString(), by: auth.uid || '' }));
    return json({ ok: true, off });
  }

  if(path === 'aff/stats' && method === 'GET'){
    const auth = await admin(request, env, deps);
    if(auth.error) return auth.error;
    const days = Math.max(1, Math.min(180, parseInt(new URL(request.url).searchParams.get('days') || '30', 10) || 30));
    const since = istDay((deps.now || Date.now()) - (days - 1) * 86400000);
    if(!env || !env.DB) return json({ ok: true, days, since, rows: [], note: 'D1 is not bound yet' });
    try{
      const r = await env.DB.prepare('SELECT day, offer, placement, kind, campaign, n FROM aff_events WHERE day >= ? ORDER BY day LIMIT 20000').bind(since).all();
      return json({ ok: true, days, since, rows: (r && r.results) || [] });
    }catch(e){ return json({ ok: true, days, since, rows: [], note: 'counter table not ready: run the D1 migration (deploy the Worker)' }); }
  }

  return json({ error: 'not found' }, 404);
}
