/* RoamWise Vibe Match: pure logic (no DOM). Quiz -> travel personality -> matched group trips and hostels.
   Tested in tests/vibe-match.test.mjs. Catalogue entries live in vibe/catalog.json (see CHATGPT-HANDOFF-VIBE-MATCH.md).
   Five axes, each 0..10: social (alone -> crowd), pace (slow -> packed), thrill (calm -> adrenaline),
   plan (spontaneous -> planned), comfort (shoestring -> comfort). */

export const AXES = ['social', 'pace', 'thrill', 'plan', 'comfort'];
const MID = 5;

export const PERSONAS = [
  { id: 'mountain-monk', emoji: '🧘', name: 'Mountain Monk', line: 'Silence is your itinerary.', v: { social: 2, pace: 1, thrill: 3, plan: 5, comfort: 4 }, tags: ['quiet', 'spiritual', 'nature'], traits: ['Sunrise over selfies', 'One place, many days', 'Temples and tall pines'] },
  { id: 'chai-philosopher', emoji: '☕', name: 'Chai Philosopher', line: 'Every café is a conversation.', v: { social: 6, pace: 2, thrill: 2, plan: 3, comfort: 5 }, tags: ['cafe', 'culture', 'quiet'], traits: ['Long talks, slow towns', 'Bookshops over bucket lists', 'Third chai is research'] },
  { id: 'trail-hunter', emoji: '🥾', name: 'Trail Hunter', line: 'If there is a peak, you are already on it.', v: { social: 5, pace: 8, thrill: 9, plan: 6, comfort: 2 }, tags: ['trek', 'adventure', 'nature'], traits: ['Boots before breakfast', 'Summits and campfires', 'Sore legs, full heart'] },
  { id: 'night-bus-romantic', emoji: '🚌', name: 'Night-Bus Romantic', line: 'The best plans are made at 2 am.', v: { social: 7, pace: 6, thrill: 6, plan: 1, comfort: 1 }, tags: ['budget', 'roadtrip', 'social'], traits: ['Window seat, no plan', 'Strangers become friends', 'Maggi at every dhaba'] },
  { id: 'party-nomad', emoji: '🎶', name: 'Party Nomad', line: 'The hostel common room is your stage.', v: { social: 10, pace: 7, thrill: 6, plan: 2, comfort: 3 }, tags: ['party', 'social', 'music'], traits: ['Bonfire DJ', 'Group chat founder', 'Sleep is optional'] },
  { id: 'story-collector', emoji: '📜', name: 'Story Collector', line: 'You travel for the grandmother who tells the legend.', v: { social: 5, pace: 4, thrill: 4, plan: 6, comfort: 5 }, tags: ['culture', 'village', 'food'], traits: ['Village homestays', 'Local food dares', 'Folklore notebook'] },
  { id: 'laptop-yogi', emoji: '💻', name: 'Laptop Yogi', line: 'Standup at 10, sunset at 6, yoga in between.', v: { social: 4, pace: 3, thrill: 3, plan: 8, comfort: 7 }, tags: ['workation', 'wellness', 'quiet'], traits: ['Fast Wi-Fi, slow mornings', 'Month-long stays', 'Calls with a view'] },
  { id: 'comfort-explorer', emoji: '🛏️', name: 'Comfort Explorer', line: 'Adventure, but with a hot shower.', v: { social: 4, pace: 5, thrill: 4, plan: 9, comfort: 10 }, tags: ['comfort', 'family', 'culture'], traits: ['Booked and sorted', 'Good beds matter', 'Scenic, not sweaty'] }
];

/* Each option nudges the axes; unanswered axes stay at the middle. */
export const QUESTIONS = [
  { id: 'q1', text: 'Your perfect first evening in the hills?', options: [
    { id: 'a', label: 'Alone on a rooftop, watching the light go', d: { social: -4, pace: -2 } },
    { id: 'b', label: 'Chai and a long talk with one new friend', d: { social: 1, pace: -2 } },
    { id: 'c', label: 'Bonfire, guitar, twenty strangers', d: { social: 5, thrill: 1 } },
    { id: 'd', label: 'Early dinner. Trek starts at 5 am', d: { pace: 3, thrill: 3, plan: 2 } }] },
  { id: 'q2', text: 'How much is planned before you leave?', options: [
    { id: 'a', label: 'Nothing. I will figure it out', d: { plan: -5 } },
    { id: 'b', label: 'Just the first night', d: { plan: -2 } },
    { id: 'c', label: 'A rough day-by-day', d: { plan: 2 } },
    { id: 'd', label: 'Everything, with backups', d: { plan: 5, comfort: 1 } }] },
  { id: 'q3', text: 'Pick a bed.', options: [
    { id: 'a', label: '12-bed dorm, cheapest wins', d: { comfort: -5, social: 2 } },
    { id: 'b', label: '4-bed dorm with curtains', d: { comfort: -1 } },
    { id: 'c', label: 'Private room in a hostel', d: { comfort: 2 } },
    { id: 'd', label: 'A proper hotel, thank you', d: { comfort: 5, social: -1 } }] },
  { id: 'q4', text: 'A free day. You…', options: [
    { id: 'a', label: 'Sit in one café until it closes', d: { pace: -4, thrill: -2 } },
    { id: 'b', label: 'Walk to a village nobody mentioned', d: { pace: 1, thrill: 1 } },
    { id: 'c', label: 'Paraglide, raft, anything scary', d: { thrill: 5, pace: 2 } },
    { id: 'd', label: 'See five sights before lunch', d: { pace: 5 } }] },
  { id: 'q5', text: 'Travelling with strangers sounds…', options: [
    { id: 'a', label: 'Like my nightmare', d: { social: -5 } },
    { id: 'b', label: 'Fine, if they are quiet', d: { social: -1 } },
    { id: 'c', label: 'Fun. That is how I make friends', d: { social: 3 } },
    { id: 'd', label: 'The whole point of the trip', d: { social: 5, plan: -1 } }] },
  { id: 'q6', text: 'Which souvenir do you bring home?', options: [
    { id: 'a', label: 'A calm mind', d: { pace: -2, thrill: -2 } },
    { id: 'b', label: 'A local recipe and its story', d: { pace: -1 } },
    { id: 'c', label: 'A summit photo', d: { thrill: 3 } },
    { id: 'd', label: '40 new Instagram follows', d: { social: 3 } }] },
  { id: 'q7', text: 'Your laptop on this trip?', options: [
    { id: 'a', label: 'Left at home, phone on flight mode', d: { plan: -1 } },
    { id: 'b', label: 'Only for photos', d: {} },
    { id: 'c', label: 'A few calls, nothing heavy', d: { plan: 2, comfort: 1 } },
    { id: 'd', label: 'Full workweek from the mountains', d: { plan: 3, comfort: 2, pace: -2 } }] },
  { id: 'q8', text: 'It rains all day. Mood?', options: [
    { id: 'a', label: 'Perfect. Book, blanket, window', d: { pace: -3, social: -2 } },
    { id: 'b', label: 'Card games with the hostel crowd', d: { social: 3 } },
    { id: 'c', label: 'Rain trek. Mud is character', d: { thrill: 4, comfort: -2 } },
    { id: 'd', label: 'Annoyed. Plan B was booked anyway', d: { plan: 3, comfort: 2 } }] }
];

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/* answers: { q1: 'a', ... }. Unknown ids are ignored, so a tampered URL cannot break scoring. */
export function profileFrom(answers) {
  const p = Object.fromEntries(AXES.map(a => [a, MID]));
  for (const q of QUESTIONS) {
    const opt = q.options.find(o => o.id === (answers || {})[q.id]);
    if (!opt) continue;
    for (const [axis, delta] of Object.entries(opt.d)) if (axis in p) p[axis] += delta * 0.6;
  }
  for (const a of AXES) p[a] = Math.round(clamp(p[a], 0, 10) * 10) / 10;
  return p;
}

export function distance(a, b) {
  return Math.sqrt(AXES.reduce((s, k) => s + ((a[k] ?? MID) - (b[k] ?? MID)) ** 2, 0));
}
const MAX_DIST = Math.sqrt(AXES.length * 100);
export const closeness = (a, b) => Math.round(100 * (1 - distance(a, b) / MAX_DIST));

export function personaFor(profile) {
  const ranked = PERSONAS.map(p => ({ p, d: distance(profile, p.v) })).sort((x, y) => x.d - y.d);
  return { main: ranked[0].p, runnerUp: ranked[1].p, fit: closeness(profile, ranked[0].p.v) };
}
export const personaById = id => PERSONAS.find(p => p.id === id) || null;

/* Bayesian average so one 5-star review never beats 200 strong ones (prior m over C reviews). */
export function fairRating(r, m = 4.2, C = 10) {
  if (!r || !Number.isFinite(r.value) || !Number.isFinite(r.count) || r.count < 1) return null;
  const value = clamp(r.value, 1, 5), count = Math.floor(r.count);
  return { score: Math.round(((C * m + value * count) / (C + count)) * 10) / 10, count, source: String(r.source || 'roamwise') };
}

/* A catalogue entry is shown only when it is complete enough to be honest about. */
export function validEntry(e) {
  return !!(e && (e.type === 'trip' || e.type === 'hostel') && typeof e.name === 'string' && e.name.trim()
    && typeof e.url === 'string' && /^https:\/\//.test(e.url) && e.vibe && typeof e.vibe === 'object');
}
export const safetyBadge = e => !!(e && e.safety && e.safety.registered === true && e.safety.insured === true);

export function scoreEntry(profile, persona, e, learned = null, today = null) {
  let s = closeness(profile, e.vibe);
  s += learnedBoost(learned, persona.id, e, today);
  const shared = (e.tags || []).filter(t => persona.tags.includes(t)).length;
  s += Math.min(shared, 3) * 4;
  const r = fairRating(e.rating);
  if (r) s += Math.round((r.score - 4) * 6);
  if (e.type === 'trip' && safetyBadge(e)) s += 3;
  return clamp(Math.round(s), 0, 100);
}

/* filters: { type, maxPrice, place } all optional. Samples appear only when includeSamples is true. */
export function matchCatalogue(profile, persona, entries, filters = {}, includeSamples = false, learned = null, today = null) {
  const place = String(filters.place || '').trim().toLowerCase();
  return (Array.isArray(entries) ? entries : [])
    .filter(validEntry)
    .filter(e => includeSamples || !e.sample)
    .filter(e => !filters.type || e.type === filters.type)
    .filter(e => !filters.maxPrice || !Number.isFinite(e.priceFrom) || e.priceFrom <= filters.maxPrice)
    .filter(e => !place || String(e.place || '').toLowerCase().includes(place))
    .map(e => ({ e, score: scoreEntry(profile, persona, e, learned, today), rating: fairRating(e.rating), safe: safetyBadge(e), stale: isStale(e, today) }))
    .sort((a, b) => b.score - a.score || (a.e.priceFrom || 0) - (b.e.priceFrom || 0));
}

/* Outbound links carry RoamWise attribution so organisers and chains can see the leads we send. */
export function outboundUrl(url, personaId) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:') return '';
    u.searchParams.set('utm_source', 'roamwise'); u.searchParams.set('utm_medium', 'vibe-match');
    if (personaId) u.searchParams.set('utm_campaign', personaId);
    return u.toString();
  } catch { return ''; }
}

const REF_RE = /^RW[A-Z2-7]{8}$/;
export function shareLink(personaId, refCode, base = 'https://roamwise.co.in/vibe/') {
  const u = new URL(base);
  if (personaById(personaId)) u.searchParams.set('p', personaId);
  if (REF_RE.test(String(refCode || ''))) u.searchParams.set('ref', refCode);
  return u.toString();
}
export function shareText(persona, link) {
  return 'I got ' + persona.emoji + ' ' + persona.name + ' on RoamWise Vibe Match: "' + persona.line + '" What travel personality are you? ' + link;
}
export const whatsappLink = text => 'https://wa.me/?text=' + encodeURIComponent(text);

/* ---------- learning (vibe/learned.json, built weekly by tools/vibe-learn.mjs) ----------
   For each persona: how often a listing is opened per quiz result, shrunk toward that persona's
   average so a handful of clicks cannot swing anything. Boosts are bounded (-6..+8) and only one
   ingredient of the score, so vibe fit still leads. New listings get a short exploration boost so
   they are seen at all; listings whose price check is old are nudged down and labelled. */
export const LEARN = { alpha: 30, minResults: 20, maxUp: 8, maxDown: -6, newDays: 21, newBoost: 3, staleDays: 45, stalePenalty: 4 };
const DAY = 86400000;
const ageDays = (iso, today) => {
  const t = Date.parse(String(iso || '') + 'T00:00:00Z'), now = today ? Date.parse(today + 'T00:00:00Z') : Date.now();
  return Number.isFinite(t) && Number.isFinite(now) ? Math.floor((now - t) / DAY) : null;
};
export const isStale = (e, today = null) => { const a = ageDays(e && e.checked, today); return a != null && a > LEARN.staleDays; };

export function learnBoosts(personas, itemsShown = 12) {
  const out = {};
  for (const [pid, p] of Object.entries(personas || {})) {
    if (!personaById(pid) || !p || !(p.result >= LEARN.minResults)) continue;
    const clicks = p.clicks || {}, total = Object.values(clicks).reduce((a, b) => a + (Number(b) || 0), 0);
    const base = (total + 1) / (p.result * itemsShown + LEARN.alpha);   // average opens per listing per result
    const boosts = {};
    for (const [item, c] of Object.entries(clicks)) {
      const rate = ((Number(c) || 0) + LEARN.alpha * base) / (p.result + LEARN.alpha);
      const b = Math.round(4 * Math.log2(rate / base));
      if (b) boosts[item] = clamp(b, LEARN.maxDown, LEARN.maxUp);
    }
    out[pid] = { results: p.result, shares: p.share || 0, boosts };
  }
  return out;
}

export function learnedBoost(learned, personaId, e, today = null) {
  let b = 0;
  const p = learned && learned.personas && learned.personas[personaId];
  if (p && p.boosts && Number.isFinite(p.boosts[e.id])) b += clamp(p.boosts[e.id], LEARN.maxDown, LEARN.maxUp);
  const age = ageDays(e.added || e.checked, today);
  const seen = p && p.boosts && e.id in p.boosts;
  if (!seen && age != null && age >= 0 && age <= LEARN.newDays) b += LEARN.newBoost;
  if (isStale(e, today)) b -= LEARN.stalePenalty;
  return b;
}

/* Small anonymous event for the counters. Returns null for anything the Worker would reject. */
export function eventPayload(kind, personaId, itemId = '') {
  if (!personaById(personaId) || !['result', 'click', 'share'].includes(kind)) return null;
  if (kind === 'click') return /^[a-z0-9][a-z0-9-]{0,63}$/.test(itemId) ? { p: personaId, k: kind, i: itemId } : null;
  return { p: personaId, k: kind };
}
