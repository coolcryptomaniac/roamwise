/* ============================================================================
   worker/handlers/vibe-events.js — Vibe Match learning counters
   ============================================================================
   POST /vibe/event  {p, i, k}   public: count one quiz result, listing click or share (rate limited)
   GET  /vibe/stats?days=60      public: totals per persona and listing (edge cached 1 h)

   What is stored: a daily total per persona, listing id and kind in D1 table
   vibe_events (migration 0014). No account, IP, device id or quiz answers.
   The weekly job tools/vibe-learn.mjs turns /vibe/stats into vibe/learned.json,
   which nudges ranking toward what each personality actually opens.
   Counting is best-effort: the visitor's click never fails on our bookkeeping.
   Named exports only (see lib/http.js). */
import { json, CORS } from '../lib/http.js';
import { overLimit, clientIp } from '../lib/rate-limit.js';

export const PERSONA_IDS = new Set(['mountain-monk', 'chai-philosopher', 'trail-hunter', 'night-bus-romantic', 'party-nomad', 'story-collector', 'laptop-yogi', 'comfort-explorer']);
export const KINDS = new Set(['result', 'click', 'share']);
const ITEM_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const DAILY_CAP = 20000;
const MIN_PUBLIC = 3;   // totals below this are left out of /vibe/stats

export function istDay(ms){ return new Date((ms == null ? Date.now() : ms) + 19800000).toISOString().slice(0, 10); }

/* Clicks need a listing id; results and shares never carry one. Anything else is rejected. */
export function cleanVibeEvent(body){
  if(!body || typeof body !== 'object') return null;
  const persona = String(body.p || ''), kind = String(body.k || ''), item = String(body.i || '').toLowerCase();
  if(!PERSONA_IDS.has(persona) || !KINDS.has(kind)) return null;
  if(kind === 'click') return ITEM_RE.test(item) ? { persona, kind, item } : null;
  return { persona, kind, item: '' };
}

/* Sums daily rows into persona -> {result, share, clicks:{item:n}} and drops small totals. */
export function summarise(rows){
  const out = {};
  for(const r of Array.isArray(rows) ? rows : []){
    if(!PERSONA_IDS.has(r.persona) || !KINDS.has(r.kind)) continue;
    const p = out[r.persona] || (out[r.persona] = { result: 0, share: 0, clicks: {} });
    const n = Math.max(0, Number(r.n) || 0);
    if(r.kind === 'click') p.clicks[r.item] = (p.clicks[r.item] || 0) + n; else p[r.kind] += n;
  }
  for(const p of Object.values(out)) for(const [k, v] of Object.entries(p.clicks)) if(v < MIN_PUBLIC) delete p.clicks[k];
  return out;
}

export async function handleVibeEvents(request, env, path, ctx, deps){
  deps = deps || {};
  if(path === 'vibe/event' && request.method === 'POST'){
    let body = null;
    try{ const t = await request.text(); body = t.length <= 300 ? JSON.parse(t) : null; }catch(_){ body = null; }
    const ev = cleanVibeEvent(body);
    if(!ev) return json({ ok: false, error: 'bad_event' }, 400);
    if(await overLimit('vibe-ip', clientIp(request), 60, 600, deps.cache)) return json({ ok: true, counted: false });
    if(await overLimit('vibe-day', 'all', DAILY_CAP, 86400, deps.cache)) return json({ ok: true, counted: false });
    if(!env || !env.DB) return json({ ok: true, counted: false });
    try{
      await env.DB.prepare('INSERT INTO vibe_events (day, persona, item, kind, n) VALUES (?, ?, ?, ?, 1) ON CONFLICT(day, persona, item, kind) DO UPDATE SET n = n + 1')
        .bind(istDay(deps.now), ev.persona, ev.item, ev.kind).run();
      return json({ ok: true, counted: true });
    }catch(_){ return json({ ok: true, counted: false }); }
  }
  if(path === 'vibe/stats' && request.method === 'GET'){
    const days = Math.max(1, Math.min(180, parseInt(new URL(request.url).searchParams.get('days') || '60', 10) || 60));
    const since = istDay((deps.now || Date.now()) - (days - 1) * 86400000);
    let personas = {}, note;
    if(env && env.DB){
      try{
        const r = await env.DB.prepare('SELECT persona, item, kind, SUM(n) AS n FROM vibe_events WHERE day >= ? GROUP BY persona, item, kind LIMIT 20000').bind(since).all();
        personas = summarise((r && r.results) || []);
      }catch(_){ note = 'counter table not ready: deploy the Worker to run migration 0014'; }
    } else note = 'D1 is not bound yet';
    return new Response(JSON.stringify({ ok: true, days, since, personas, ...(note ? { note } : {}) }), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600', ...CORS } });
  }
  return json({ error: 'not found' }, 404);
}
