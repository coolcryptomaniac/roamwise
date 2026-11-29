/* Tiered quota for every outside service that has a free allowance we must not exceed (TomTom, Brave).
   Per-plan numbers come from worker/lib/tier-matrix.js. Two limits per call, both per UTC day:
   - the traveller's allowance, set by their RoamWise plan: highest tier gets the most, free gets none
     or very few, signed-out visitors get none;
   - the app-wide provider cap, kept safely below the provider's free daily quota so RoamWise never
     reaches a paid step even with millions of users (requests over the cap are refused, not billed).
   Counters live in D1 (binding DB, table service_usage). With no DB the meter fails closed. */
import { managedAITier } from './ai-entitlements.js';
import { limit } from './tier-matrix.js';

const perDay = (feature) => ({ anon: 0, free: limit(feature, 'free'), plus: limit(feature, 'plus'), pro: limit(feature, 'pro'), elite: limit(feature, 'elite'), founder: limit(feature, 'founder') });

export const SERVICES = Object.freeze({
  // One allowance for every TomTom tool (live traffic, drive time with live delay, nearby essentials):
  // all are "non-tile" requests sharing TomTom Freemium's 2,500 free a day (over-quota requests are
  // blocked, not billed). RoamWise stops at 2,000. Founder = Elite: the founder offer promises Elite features.
  'tomtom': {
    label: 'Live travel checks',
    providerDailyCap: 2000,
    perDay: perDay('liveTravel'),
  },
  // Brave Search API: no free plan since Feb 2026, only a $5 monthly credit (~1,000 searches) and the card
  // is billed above it. RoamWise stops at 800 a month (and 40 a day so one busy day cannot use the month).
  // RoamWise Match: no outside provider (Firestore + D1 only), so no provider cap; calls pass provider:false.
  'match-like': { label: 'RoamWise Match collab likes', providerDailyCap: Infinity, perDay: perDay('matchLikes') },
  // Counted per week: callers pass date = Monday of the week (match-swipe-core.js weekStart).
  'match-priority': { label: 'Priority likes', providerDailyCap: Infinity, perDay: perDay('matchPriority') },
  'brave': {
    label: 'Live web searches',
    providerDailyCap: 40,
    providerMonthlyCap: 800,
    perDay: perDay('liveSearch'),
  },
});

export function allowance(service, tier){
  const s = SERVICES[service]; if(!s) return 0;
  const n = s.perDay[tier]; return Number.isFinite(n) ? n : 0;
}

export function day(date){ return (date || new Date()).toISOString().slice(0, 10); }

async function bump(db, d, scope, service){
  const row = await db.prepare('INSERT INTO service_usage (day, scope, service, n) VALUES (?1, ?2, ?3, 1) ON CONFLICT (day, scope, service) DO UPDATE SET n = n + 1 RETURNING n').bind(d, scope, service).first();
  return Number(row && row.n) || 0;
}
async function undo(db, d, scope, service){
  try{ await db.prepare('UPDATE service_usage SET n = n - 1 WHERE day = ?1 AND scope = ?2 AND service = ?3 AND n > 0').bind(d, scope, service).run(); }catch(e){ /* best effort */ }
}

/* Read-only: what is left today for this traveller (no write). */
export async function remaining(env, service, uid, tier, date){
  const limit = allowance(service, tier); if(!limit || !uid) return { limit, used: 0, left: 0 };
  if(!env.DB) return { limit, used: 0, left: 0, reason: 'meter_not_configured' };
  const row = await env.DB.prepare('SELECT n FROM service_usage WHERE day = ?1 AND scope = ?2 AND service = ?3').bind(day(date), 'u:' + uid, service).first();
  const used = Number(row && row.n) || 0; return { limit, used, left: Math.max(0, limit - used) };
}

/* reserve(env, {service, uid, tier, provider}) -> {ok, reason, left}. provider:false skips the app-wide counter
   (use it when the answer comes from our cache and the provider is not called). */
export async function reserve(env, opts){
  const { service, uid, tier } = opts, s = SERVICES[service], d = day(opts.date);
  if(!s) return { ok: false, reason: 'unknown_service' };
  const limit = allowance(service, tier);
  if(!uid) return { ok: false, reason: 'signin_required', limit };
  if(limit <= 0) return { ok: false, reason: 'upgrade_required', limit };
  if(!env.DB) return { ok: false, reason: 'meter_not_configured', limit };
  const mine = await bump(env.DB, d, 'u:' + uid, service);
  if(mine > limit){ await undo(env.DB, d, 'u:' + uid, service); return { ok: false, reason: 'daily_limit', limit, left: 0 }; }
  if(opts.provider !== false){
    const all = await bump(env.DB, d, 'provider', service);
    if(all > s.providerDailyCap){ await undo(env.DB, d, 'provider', service); await undo(env.DB, d, 'u:' + uid, service); return { ok: false, reason: 'provider_cap', limit, left: limit - mine + 1 }; }
    if(s.providerMonthlyCap){
      const m = d.slice(0, 7), month = await bump(env.DB, m, 'provider-month', service);
      if(month > s.providerMonthlyCap){ await undo(env.DB, m, 'provider-month', service); await undo(env.DB, d, 'provider', service); await undo(env.DB, d, 'u:' + uid, service); return { ok: false, reason: 'provider_cap', limit, left: limit - mine + 1 }; }
    }
  }
  return { ok: true, limit, left: Math.max(0, limit - mine) };
}

export function tierOf(userDoc){ return managedAITier(userDoc); }
