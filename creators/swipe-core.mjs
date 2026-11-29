/* creators/swipe-core.mjs — on-device learning and fun for RoamWise Match (no I/O; tests: tests/match-swipe.test.mjs).

   Learning (like CoffeeSpace's "swipe data" graph, but private to the device): every swipe nudges small
   weights for what the card had (niches, region, deal style, tags, kind). The next cards are ranked by
   the server's fit score plus what you have shown you like, with a little exploration so the deck never
   becomes an echo chamber. Nothing about passes is sent anywhere. */
export const KEY = 'rw_match_swipe_v1';
const LR = { like: 1, priority: 2, pass: -0.6, info: 0.25 };
const DECAY = 0.97, CAP = 6, MAX_FEATURES = 220;

export function features(card = {}){
  const f = [];
  for(const t of card.themes || []) f.push('t:' + t);
  for(const t of (card.offer && card.offer.needs) || []) f.push('t:' + t);
  for(const m of card.modes || []) f.push('m:' + m);
  for(const g of card.tags || []) if(g !== 'likedYou' && g !== 'top') f.push('g:' + g);
  for(const p of card.platforms || []) f.push('p:' + p);
  if(card.region) f.push('r:' + String(card.region).toLowerCase());
  if(card.kind) f.push('k:' + String(card.kind).toLowerCase());
  return [...new Set(f)];
}

export function emptyState(){ return { v: 1, w: {}, n: 0, likes: 0, passes: 0, streak: 0, lastDay: '', today: '', todaySwipes: 0, rewindsToday: 0, history: [] }; }

export function learn(state, card, action){
  const s = state || emptyState(), step = LR[action] || 0;
  if(!step) return s;
  for(const k of Object.keys(s.w)) s.w[k] *= DECAY;
  const f = features(card), share = step / Math.sqrt(Math.max(1, f.length));
  for(const k of f) s.w[k] = Math.max(-CAP, Math.min(CAP, (s.w[k] || 0) + share));
  const keys = Object.keys(s.w);
  if(keys.length > MAX_FEATURES){ keys.sort((a, b) => Math.abs(s.w[a]) - Math.abs(s.w[b])); for(const k of keys.slice(0, keys.length - MAX_FEATURES)) delete s.w[k]; }
  for(const k of Object.keys(s.w)) if(Math.abs(s.w[k]) < 0.01) delete s.w[k];
  if(action !== 'info'){ s.n++; if(action === 'pass') s.passes++; else s.likes++; s.history = [...(s.history || []), { k: card.key, a: action }].slice(-60); }
  return s;
}

export function affinity(state, card){
  const w = (state && state.w) || {}, f = features(card);
  if(!f.length) return 0;
  return f.reduce((a, k) => a + (w[k] || 0), 0) / Math.sqrt(f.length);
}

/* Small deterministic "random" so the order is stable within a day but changes tomorrow. */
function hash(s){ let h = 2166136261; for(let i = 0; i < s.length; i++){ h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; }

/* score = server fit (0-100) + learned affinity x 8 + exploration; liked-you always near the top. */
export function rank(cards, state, opts = {}){
  const day = opts.day || new Date().toISOString().slice(0, 10), explore = opts.explore == null ? 0.15 : opts.explore;
  const seen = new Set(((state && state.history) || []).map((h) => h.k));
  return (cards || []).filter((c) => !seen.has(c.key)).map((c) => {
    const r = hash(day + c.key), wild = r < explore;
    const s = (c.score || 50) + affinity(state, c) * 8 + (wild ? 25 * r / explore : 0) + ((c.tags || []).includes('likedYou') ? 30 : 0);
    return { ...c, _s: s, _explore: wild };
  }).sort((a, b) => b._s - a._s || (a.key < b.key ? -1 : 1));
}

/* What you seem to like, in words, from the strongest positive weights. */
export function tasteLine(state, n = 3){
  const w = (state && state.w) || {};
  const pos = Object.keys(w).filter((k) => w[k] > 0.4 && /^(t|r|m):/.test(k)).sort((a, b) => w[b] - w[a]).slice(0, n);
  return pos.map((k) => { const v = k.slice(2); return k[0] === 'm' ? (v === 'barter' ? 'hosted barter' : v + ' collabs') : v; });
}

/* Daily streak: swipe on consecutive days. */
export function touchDay(state, today){
  const s = state || emptyState();
  if(s.today !== today){
    const y = new Date(Date.parse(today + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10);
    s.streak = s.lastDay === y ? (s.streak || 0) + 1 : 1;
    s.lastDay = today; s.today = today; s.todaySwipes = 0; s.rewindsToday = 0;
  }
  return s;
}

export function canRewind(state, perDay){ return perDay < 0 || ((state && state.rewindsToday) || 0) < perDay; }

/* The last passed card can come back (likes are already sent and are not undone). */
export function rewind(state){
  const h = (state && state.history) || [];
  for(let i = h.length - 1; i >= 0; i--){
    if(h[i].a === 'pass'){ const k = h[i].k; state.history = h.slice(0, i).concat(h.slice(i + 1)); state.rewindsToday = (state.rewindsToday || 0) + 1; state.passes = Math.max(0, (state.passes || 0) - 1); return k; }
    if(h[i].a === 'like' || h[i].a === 'priority') return '';
  }
  return '';
}
