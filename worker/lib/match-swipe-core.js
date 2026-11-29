/* worker/lib/match-swipe-core.js — pure logic for RoamWise Match, the creator <-> property swipe deck.
   No I/O here (tests: tests/match-swipe.test.mjs). The handler is worker/handlers/match-swipe.js.

   Ideas borrowed, on purpose:
   - CoffeeSpace / Hinge: a small, curated deck each day, dual-sided ("both said yes"), prompts and
     reasons that go beyond a follower count, dealbreakers first (place, niche, terms).
   - Tinder / Bumble: swipe, a limited "priority" like, rewind, "liked you", verified badges, report/block,
     a safety centre, nothing personal revealed before a mutual yes.
   - LinkedIn: role, experience and trust signals; a match becomes a lasting connection (contact card).

   Cards hold ONLY public-safe fields: no phone, email, WhatsApp, owner uid or private notes. Creators who
   applied through the match form show a first name + initial, niches, area and their public profile link.

   Tags are earned from data RoamWise already has, never self-awarded: */
export const TAGS = Object.freeze({
  verified:    { label: 'Verified',          icon: '✔', why: 'RoamWise checked this listing or profile' },
  new:         { label: 'New',               icon: '✨', why: 'Joined in the last 30 days' },
  experienced: { label: 'Experienced',       icon: '🏅', why: 'Proven collaborations, reviews or a strong portfolio' },
  open:        { label: 'Open to creators',  icon: '🟢', why: 'Has published creator terms that are open now' },
  hosted:      { label: 'Stay included',     icon: '🛏', why: 'Offers hosted nights for the collaboration' },
  paid:        { label: 'Paid collabs',      icon: '₹', why: 'Pays cash for the right creator or work' },
  barter:      { label: 'Barter-friendly',   icon: '🤝', why: 'Happy to work for a hosted stay' },
  founding:    { label: 'Founding member',   icon: '🌱', why: 'One of RoamWise\'s first members' },
  ambassador:  { label: 'RoamWise ambassador', icon: '⭐', why: 'Appointed by RoamWise' },
  likedYou:    { label: 'Liked you',         icon: '💛', why: 'Already sent you a collab like' },
  top:         { label: 'Top match',         icon: '🔥', why: 'Scores highest for your niches, places and terms' },
  nearby:      { label: 'Near you',          icon: '📍', why: 'Same state or region as you' },
});

const DAY = 86400000;
const KEY_RE = /^(creator|property)-[A-Za-z0-9_-]{1,90}$/;
export const validKey = (k) => typeof k === 'string' && KEY_RE.test(k);
export const roleOf = (k) => (validKey(k) ? k.split('-')[0] : '');
export const opposite = (role) => (role === 'creator' ? 'property' : role === 'property' ? 'creator' : '');
export const pairId = (from, to) => from + '__' + to;
export const safeId = (s) => String(s || '').replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 90);
export function canLike(from, to){ return validKey(from) && validKey(to) && from !== to && roleOf(from) !== roleOf(to); }

const clip = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
const list = (v, n = 8) => (Array.isArray(v) ? v : String(v || '').split(/[,;|]/)).map((x) => clip(x, 40).toLowerCase()).filter(Boolean).slice(0, n);
const uniq = (a) => [...new Set(a)];
function ms(v){ if(!v) return 0; const t = typeof v === 'number' ? v : Date.parse(v); return Number.isFinite(t) ? t : 0; }
function httpsUrl(u){ const s = String(u || '').trim(); return /^https:\/\/[^\s"'<>]{3,300}$/i.test(s) ? s : ''; }
function shortName(name){ const p = clip(name, 60).split(' ').filter(Boolean); return p.length > 1 ? p[0] + ' ' + p[p.length - 1][0].toUpperCase() + '.' : (p[0] || 'Creator'); }

/* CRM stages that never show in anyone's deck. */
const HIDDEN_STAGES = new Set(['rejected', 'declined', 'spam', 'blocked', 'lost', 'closed', 'hold', 'paused', 'removed']);
const REVIEWED_STAGES = new Set(['contacted', 'active', 'bookable', 'approved', 'verified', 'partner', 'won', 'signed']);

/* A creator who applied through /creators/match.html (crm, seg 'creator'). */
export function creatorCard(id, d = {}, nowMs = Date.now()){
  if(!d || !['creator', 'yogapreneur'].includes(d.seg) || d.consent !== true) return null;
  if(HIDDEN_STAGES.has(String(d.stage || '').toLowerCase())) return null;
  const mp = d.matchProfile || {}, loc = (d.barter && d.barter.location) || mp.location || {};
  const niches = uniq(list(mp.niches || d.niche, 6)), modes = list(mp.dealModes || [], 3), services = list(mp.services || d.creatorServices, 6);
  const link = httpsUrl(mp.profileUrl || d.handle);
  if(!link && !niches.length) return null;
  const tags = [];
  if(REVIEWED_STAGES.has(String(d.stage || '').toLowerCase()) || /verified|approved|partner|ambassador/i.test(String(d.tier || ''))) tags.push('verified');
  if(nowMs - ms(d.createdAt) < 30 * DAY) tags.push('new');
  if((Number(d.refSales) || 0) > 0 || (Number(mp.claimedFollowers) || 0) >= 10000 || services.length >= 4) tags.push('experienced');
  if(modes.includes('barter') || d.acceptsBarter === true) tags.push('barter');
  if(modes.includes('paid') || (Number(d.creatorMinimum) || 0) > 0) tags.push('paid');
  if(/founding/i.test(String(d.src || '') + ' ' + String(d.code || ''))) tags.push('founding');
  return {
    key: 'creator-' + safeId(id), role: 'creator', name: shortName(d.name), kind: d.kind === 'artist' ? 'Artist' : d.seg === 'yogapreneur' ? 'Wellness teacher' : 'Creator',
    place: clip(loc.town || '', 50), region: clip(loc.state || '', 40),
    themes: niches, platforms: list(mp.platforms, 4), modes, services,
    destinations: list(mp.destinations, 6), link, photo: '',
    blurb: clip(mp.note || '', 220) || (niches.length ? 'Creates ' + niches.slice(0, 3).join(', ') + ' content' + (mp.destinations && mp.destinations.length ? ' around ' + list(mp.destinations, 2).join(' and ') : '') + '.' : ''),
    offer: { minimumCash: Math.max(0, Number(mp.minimumCash) || 0) },
    tags: uniq(tags), joined: ms(d.createdAt) || 0,
  };
}

/* A public, consented artist or ambassador from creators/artists-data.json. */
export function artistCard(a = {}){
  if(!a || !a.id || !a.name) return null;
  const tags = ['verified', 'experienced'];
  if(/ambassador/i.test(String(a.role || ''))) tags.push('ambassador');
  return {
    key: 'creator-' + safeId(a.id), role: 'creator', name: clip(a.name, 60), kind: clip(a.role || 'Artist', 40),
    place: '', region: clip(a.state, 40), themes: list(a.themes, 6), platforms: a.instagram ? ['instagram'] : [], modes: ['barter', 'paid'],
    services: list(a.confirmedServices, 6), destinations: [], link: httpsUrl(a.website || a.instagram),
    photo: a.photo && /^\/assets\//.test(String(a.photo.src || '')) ? a.photo.src : '',
    blurb: clip(a.studio ? a.studio + ': ' + list(a.confirmedServices, 3).join(', ') : '', 220),
    offer: {}, tags, joined: 0,
  };
}

/* Same rule as partners-data.js rwStayPublicEligible: only stays the website already shows to guests. */
const SELF_MOU = 'RW-PMOU-2026-09-27-V4';
const FOUNDER_OK = new Set(['Mohit Pandey · 2026-10-18', 'Mohit Pandey · 2026-11-06']);
export function publicEligible(p){
  return !!p && p.listingReady === true && (p.verified === 'signed'
    || (p.verified === 'self-listed' && p.enquiryOnly === true && !!p.selfListed && p.selfListed.mouVersion === SELF_MOU)
    || (p.verified === 'founder-approved' && p.enquiryOnly === true && FOUNDER_OK.has(p.founderApproval)));
}

/* Live config/partners + the website's seed (data/partner-seed-public.json), merged the way js/misc/partners.js does:
   the same property under two ids (admin p_hotel_milan_heights, seed p_milan_heights) becomes one, with the seed id;
   live fields win, the seed fills what live lacks (photos, property type). */
const twinKey = (p) => String((p && p.zone) || '').toLowerCase() + '|' + String((p && p.name) || '').toLowerCase().replace(/^hotel\s+/, '').replace(/[^a-z0-9]+/g, '');
export function mergePartners(live, seed){
  const S = Array.isArray(seed) ? seed : [], out = [], used = new Set();
  for(const p of Array.isArray(live) ? live : []){
    if(!p) continue;
    const s = S.find((x) => x.id === p.id) || S.find((x) => twinKey(x) === twinKey(p));
    const m = { ...(s || {}) };
    for(const [k, v] of Object.entries(p)) if(v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length)) m[k] = v;
    if(s){ m.id = s.id; used.add(s.id); }
    out.push(m);
  }
  for(const s of S) if(!used.has(s.id) && !out.some((x) => x.id === s.id)) out.push({ ...s });
  return out;
}

export function propertyKind(p = {}){
  const t = String(p.propertyType || p.type || '').trim();
  if(t) return t.slice(0, 40).replace(/^./, (c) => c.toUpperCase());
  const n = String(p.name || '');
  if(/^hotel\b|\bhotel$/i.test(n)) return 'Hotel';
  for(const [re, k] of [[/homestay/i, 'Homestay'], [/resort/i, 'Resort'], [/villa/i, 'Villa'], [/cottage/i, 'Cottage'], [/camp/i, 'Camp'], [/hostel/i, 'Hostel'], [/retreat/i, 'Retreat']]) if(re.test(n)) return k;
  return 'Stay';
}
function photoUrl(x){
  const s = String((x && typeof x === 'object' ? x.src : x) || '').trim();
  if(/^assets\/[A-Za-z0-9/_.-]+\.(jpe?g|png|webp)$/i.test(s)) return '/' + s;
  return /^(\/assets\/[A-Za-z0-9/_.-]+|https:\/\/[^\s"'<>]+)$/i.test(s) ? s : '';
}

/* A public property (config/partners merged with the seed) joined with its creator terms (config/creatorPolicies + seed). */
export function propertyCard(p = {}, policy = null, nowMs = Date.now()){
  if(!p || !p.id || !p.name || (p.cat && p.cat !== 'stay')) return null;
  if(!publicEligible(p)) return null;
  const signed = p.verified === 'signed', self = p.verified === 'self-listed';
  if(policy && policy.status === 'closed') return null;
  const badges = Array.isArray(p.badges) ? p.badges : [];
  const tags = [];
  if(signed || badges.some((b) => ['verified', 'trusted', 'checked', 'gst'].includes(b))) tags.push('verified');
  if(self && nowMs - ms(p.selfListed && p.selfListed.at) < 30 * DAY) tags.push('new');
  if(badges.some((b) => ['loved', 'slept', 'signature'].includes(b)) || ((Number(p.rating) || 0) >= 4.5 && (Number(p.reviews) || 0) >= 50)) tags.push('experienced');
  const fs = (policy && policy.freeStay) || {}, cash = Math.max(Number(policy && policy.upfrontCash) || 0, Number(policy && policy.performanceCash && policy.performanceCash.max) || 0);
  if(policy && policy.status === 'open') tags.push('open');
  if((Number(fs.nights) || 0) > 0) tags.push('hosted', 'barter');
  if(cash > 0) tags.push('paid');
  if(p.founding === true) tags.push('founding');
  const photos = (Array.isArray(p.photos) ? p.photos : []).concat(p.heroImage ? [p.heroImage] : []).map(photoUrl).filter(Boolean);
  const photo = photos[0] || '';
  const kind = propertyKind(p);
  const name = kind === 'Hotel' ? String(p.name).replace(/^hotel\s+/i, '') : p.name;
  const needs = list(policy && policy.needs && policy.needs.niches, 5);
  return {
    key: 'property-' + safeId(p.id), role: 'property', name: clip(name, 80), kind: clip(kind, 40), photos: photos.slice(0, 4),
    place: clip(p.area || (policy && policy.location && policy.location.town) || '', 60), region: clip(p.zone || p.state || '', 40),
    themes: uniq(list(p.tags || p.segments, 6).concat(list(policy && policy.niches, 6))).slice(0, 8), platforms: [],
    modes: uniq([(Number(fs.nights) || 0) > 0 ? 'barter' : '', cash > 0 ? 'paid' : ''].filter(Boolean)),
    services: [], destinations: [], link: 'https://www.roamwise.co.in/?stay=' + encodeURIComponent(p.id), photo,
    blurb: clip(p.hook || (policy && policy.reason) || '', 220),
    offer: { nights: Number(fs.nights) || 0, weekdaysOnly: !!fs.weekdaysOnly, meals: !!fs.meals, cashMax: cash, needs, openStatus: policy ? policy.status : '' },
    tags: uniq(tags), joined: ms(p.selfListed && p.selfListed.at) || 0,
  };
}

/* Match a policy (propertyId p_xxx or name) to a partner entry. */
export function policyFor(p, policies){
  const n = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return (policies || []).find((x) => x && (x.propertyId === p.id || (x.name && n(x.name) === n(p.name)))) || null;
}

/* How well a card fits the viewer (0-100): niches/themes, place, deal style. The device adds learning on top. */
export function baseScore(me, card){
  if(!me) return 50;
  const mine = new Set([...(me.themes || []), ...(me.destinations || [])]), theirs = [...(card.themes || []), ...((card.offer && card.offer.needs) || [])];
  const themeHits = theirs.filter((t) => mine.has(t)).length;
  const modeHit = (me.modes || []).some((m) => (card.modes || []).includes(m));
  const sameRegion = me.region && card.region && me.region.toLowerCase() === card.region.toLowerCase();
  const placeHit = (card.destinations || []).concat([card.place, card.region]).some((x) => x && (me.destinations || []).some((d) => String(x).toLowerCase().includes(d)));
  let s = 35 + Math.min(30, themeHits * 12) + (modeHit ? 15 : 0) + (sameRegion ? 10 : 0) + (placeHit ? 10 : 0);
  if((card.tags || []).includes('verified')) s += 5;
  if((card.tags || []).includes('open')) s += 5;
  return Math.max(0, Math.min(100, s));
}

/* The deck one viewer sees: opposite role, minus self, already-liked and blocked; liked-you surfaced by plan. */
export function deckFor(viewer, cards, opts = {}){
  const role = opposite(viewer.role), liked = new Set(opts.liked || []), blocked = new Set(opts.blocked || []), likedYou = new Set(opts.likedYou || []);
  const reveal = Number.isFinite(opts.seeLikes) ? opts.seeLikes : 0;
  let shown = 0;
  const out = [];
  for(const c of cards || []){
    if(!c || c.role !== role || c.key === viewer.key || liked.has(c.key) || blocked.has(c.key)) continue;
    const tags = (c.tags || []).filter((t) => t !== 'likedYou' && t !== 'top' && t !== 'nearby');
    const score = baseScore(viewer, c);
    if(score >= 80) tags.push('top');
    if(viewer.region && c.region && viewer.region.toLowerCase() === c.region.toLowerCase()) tags.push('nearby');
    const lov = likedYou.has(c.key) && (reveal < 0 || shown < reveal);
    if(lov){ tags.unshift('likedYou'); shown++; }
    out.push({ ...c, tags: uniq(tags), score: lov ? score + 20 : score });
  }
  out.sort((a, b) => b.score - a.score || (b.joined || 0) - (a.joined || 0) || (a.key < b.key ? -1 : 1));
  return { cards: out.slice(0, opts.max || 60), likedYouCount: [...likedYou].filter((k) => !liked.has(k) && !blocked.has(k)).length, likedYouShown: shown };
}

/* Mutual / incoming / outgoing from matchInterest docs ({from,to}). */
export function classify(me, docs){
  const out = new Set(), inc = new Set();
  for(const d of docs || []){ if(!d) continue; if(d.from === me && validKey(d.to)) out.add(d.to); else if(d.to === me && validKey(d.from)) inc.add(d.from); }
  return { mutual: [...out].filter((k) => inc.has(k)).sort(), incoming: [...inc].filter((k) => !out.has(k)).sort(), outgoing: [...out].filter((k) => !inc.has(k)).sort() };
}

/* What the viewer looks like to the scorer (from their own card or application). */
export function viewerProfile(key, card){
  return { key, role: roleOf(key), themes: (card && card.themes) || [], destinations: (card && card.destinations) || [], modes: (card && card.modes) || [], region: (card && card.region) || '' };
}

export const REPORT_REASONS = Object.freeze(['fake', 'spam', 'unsafe', 'rude', 'payment', 'other', 'block']);

/* Monday (UTC) of this week: weekly allowances (priority likes) count from here. */
export function weekStart(nowMs){ const d = new Date(nowMs), day = (d.getUTCDay() + 6) % 7; return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day)); }
