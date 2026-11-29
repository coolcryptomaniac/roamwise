/* worker/lib/near-core.js — pure logic for "near you" push picks (no I/O; tested in tests/near-push.test.mjs).

   Input: a coarse location (0.1 degree) the person's own app sent after they switched on "Suggestions near me",
   the village index (itinerary-library/villages/near-index.json), RoamWise partner stays (stay index) and the
   homepage promo slides (data/promos.json: shop, offers, pilgrimages). Output: at most one short, specific
   notification. How many a week depends on the plan (tier-matrix.js nearbyPicks); offers at most once a week
   and only with the Offers switch on; travel picks only with the Travel ideas switch on. */
import { limit } from './tier-matrix.js';

export const NEAR_KM = 60;         // "near you": a day trip
export const WEEKEND_KM = 400;     // otherwise a weekend idea, if one is this close
const DAY = 86400000;
const TAGS = ['trek', 'remote-work', 'wedding', 'snow', 'temple', 'less-visited'];
const TAG_LINE = { trek: 'trails from the village', 'remote-work': 'quiet, good for remote work', wedding: 'a destination-wedding setting',
  snow: 'snow views in season', temple: 'an old temple nearby', 'less-visited': 'few tourists' };

export function coarse(v){ const n = Number(v); return Number.isFinite(n) ? Math.round(n * 10) / 10 : NaN; }
export function validPoint(la, lo){ return Number.isFinite(la) && Number.isFinite(lo) && la >= 6 && la <= 37.5 && lo >= 68 && lo <= 98; }

export function km(a, b, c, d){
  const p = Math.PI / 180, x = Math.sin((c - a) * p / 2), y = Math.sin((d - b) * p / 2);
  return 2 * 6371 * Math.asin(Math.sqrt(x * x + Math.cos(a * p) * Math.cos(c * p) * y * y));
}

/* ISO-ish week key (UTC Monday start) so "per week" resets every Monday 05:30 IST. */
export function weekKey(nowMs){
  const d = new Date(nowMs), day = (d.getUTCDay() + 6) % 7, monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day));
  return monday.toISOString().slice(0, 10);
}

/* Plan picks a week, spread out: 1 a week -> 6-day gap, 2 -> 3 days, 3 -> 2 days, 4 -> 1 day. */
export function picksPerWeek(tier){ return Math.max(0, limit('nearbyPicks', tier)); }
export function gapDays(perWeek){ return perWeek <= 1 ? 6 : Math.max(1, Math.floor(6 / perWeek)); }
export function isDue(row, tier, nowMs){
  const n = picksPerWeek(tier); if(!n) return false;
  const used = row.week === weekKey(nowMs) ? Number(row.week_n) || 0 : 0;
  if(used >= n) return false;
  return nowMs - (Number(row.last_sent) || 0) >= gapDays(n) * DAY - 3600e3; // an hour of slack for cron drift
}

/* Nearest villages from the compact index: look in the 1-degree cells around the point, widening if empty. */
export function nearestVillages(index, la, lo, opts = {}){
  const cells = (index && index.cells) || {}, max = opts.max || 5, maxKm = opts.maxKm || WEEKEND_KM, seen = new Set(opts.seen || []);
  const ci = Math.floor(la), cj = Math.floor(lo), out = [];
  for(let r = 1; r <= 4 && out.length < max; r++){
    out.length = 0;
    for(let i = ci - r; i <= ci + r; i++) for(let j = cj - r; j <= cj + r; j++){
      for(const v of cells[i + ',' + j] || []){
        if(seen.has(v[0])) continue;
        const d = km(la, lo, v[4], v[5]);
        if(d <= maxKm) out.push({ id: v[0], name: v[1], district: v[2], region: v[3], la: v[4], lo: v[5], tags: TAGS.filter((t, k) => v[6] & (1 << k)), km: Math.round(d) });
      }
    }
  }
  return out.sort((a, b) => a.km - b.km || (a.id < b.id ? -1 : 1)).slice(0, max);
}

export function nearestStay(stays, la, lo, maxKm = 30){
  let best = null;
  for(const s of stays || []){
    if(!Number.isFinite(Number(s.lat)) || !Number.isFinite(Number(s.lng)) || !s.property) continue;
    const d = km(la, lo, Number(s.lat), Number(s.lng));
    if(d <= maxKm && (!best || d < best.km)) best = { ...s, km: Math.round(d) };
  }
  return best;
}

/* Current shop/offer/pilgrimage slides (IST dates). Join/info slides are not pushed. */
export function activePromos(promos, nowMs){
  const today = new Date(nowMs + 5.5 * 3600e3).toISOString().slice(0, 10);
  return ((promos && promos.items) || []).filter((p) => ['shop', 'offer', 'promo', 'event'].includes(p.kind) && p.title && p.href
    && (!p.start || p.start <= today) && (!p.end || p.end >= today)).sort((a, b) => (b.priority || 0) - (a.priority || 0));
}

const ROTATION = ['village', 'itinerary', 'stay', 'offer'];

/* Decide what to send. prefs: the person's switches. Returns {kind, category, ...} or null. */
export function choose(ctx){
  const { prefs = {}, row = {}, villages = [], stay = null, promos = [], nowMs = Date.now() } = ctx;
  const travelOn = prefs.travel === true, offersOn = prefs.offers === true;
  const offerDue = offersOn && promos.length && nowMs - (Number(row.last_offer) || 0) >= 7 * DAY - 3600e3;
  const start = Math.max(0, ROTATION.indexOf(row.last_kind) + 1);
  for(let k = 0; k < ROTATION.length; k++){
    const kind = ROTATION[(start + k) % ROTATION.length];
    if(kind === 'offer'){ if(offerDue) return { kind, category: 'offers', promo: promos[(Number(row.week_n) || 0) % promos.length] }; continue; }
    if(!travelOn) continue;
    if(kind === 'stay' && stay) return { kind, category: 'travel', stay, village: villages[0] || null };
    if((kind === 'village' || kind === 'itinerary') && villages.length) return { kind, category: 'travel', village: villages[0] };
  }
  return null;
}

const hm = (min) => (min >= 60 ? Math.floor(min / 60) + ' h' + (min % 60 ? ' ' + (min % 60) + ' min' : '') : min + ' min');

/* The notification text. drive = {minutes, delayMin} for paid plans (TomTom), else null (straight-line km). */
export function compose(pick, drive){
  const dist = (v) => (drive && drive.minutes ? 'about ' + hm(drive.minutes) + ' by road' + (drive.delayMin >= 10 ? ' (traffic adds ' + drive.delayMin + ' min today)' : '') : v.km + ' km away');
  if(pick.kind === 'offer'){
    const p = pick.promo;
    return { category: 'offers', title: String(p.title), body: String(p.text || p.cta || 'See what is new on RoamWise.'), url: p.href, tag: 'offer-' + p.id };
  }
  if(pick.kind === 'stay'){
    const s = pick.stay, v = pick.village;
    return { category: 'travel', title: 'Partner stay near you: ' + s.property, body: (s.town ? s.town + ', ' : '') + s.km + ' km away' + (s.nightly ? ', from ₹' + Math.round(s.nightly).toLocaleString('en-IN') + ' a night' : '') + '. Book direct with RoamWise.',
      url: v ? '/?village=' + v.id : '/', tag: 'stay-' + s.stay };
  }
  const v = pick.village, why = v.tags.map((t) => TAG_LINE[t]).filter(Boolean).slice(0, 2).join(', ');
  const near = v.km <= NEAR_KM;
  if(pick.kind === 'itinerary') return { category: 'travel', title: (near ? 'Day trip idea: ' : 'Weekend idea: ') + v.name, body: v.name + ', ' + v.district + ' is ' + dist(v) + '. Open the ready plan: how to reach, what to see and the season guide.', url: '/?village=' + v.id, tag: 'plan-' + v.id };
  return { category: 'travel', title: (near ? 'A village near you: ' : 'Worth the drive: ') + v.name, body: v.name + ' (' + v.district + ') is ' + dist(v) + (why ? '. ' + why[0].toUpperCase() + why.slice(1) : '') + '. Photos, stays and a plan inside.', url: '/?village=' + v.id, tag: 'village-' + v.id };
}

export function seenAfter(row, pick){
  const id = pick.village && (pick.kind === 'village' || pick.kind === 'itinerary') ? pick.village.id : '';
  const list = String(row.seen || '').split(',').filter(Boolean);
  if(id) list.push(id);
  return list.slice(-40).join(',');
}
