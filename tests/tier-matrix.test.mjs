import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { TIER_ORDER, MONTHLY_PRICE_INR, LIMITS, limit } from '../worker/lib/tier-matrix.js';
import { MANAGED_AI_LIMITS } from '../worker/lib/ai-entitlements.js';
import { SERVICES, reserve } from '../worker/lib/metered-services.js';
import { BasicAIQuota } from '../worker/lib/basic-ai-quota.js';
import { handleTuskWebSearch } from '../worker/handlers/tusk-web-search.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const rank = (v) => (v < 0 ? Infinity : v);

function browserPolicies(){
  const ctx = { RWPricing: {} }; vm.createContext(ctx); vm.runInContext(read('js/pricing/usage-policy.js'), ctx);
  return ctx.RWPricing;
}

test('every limit rises with plan price; Elite gets the most; Founder lifetime = Elite', () => {
  const prices = TIER_ORDER.map(t => MONTHLY_PRICE_INR[t]);
  assert.deepEqual(prices, [...prices].sort((a, b) => a - b), 'tiers ordered by price');
  for(const [feature, row] of Object.entries(LIMITS)){
    for(let i = 1; i < TIER_ORDER.length; i++) assert.ok(rank(row[TIER_ORDER[i]]) >= rank(row[TIER_ORDER[i - 1]]), `${feature}: ${TIER_ORDER[i]} below ${TIER_ORDER[i - 1]}`);
    assert.ok(rank(row.elite) > rank(row.free), `${feature}: Elite must beat Free`);
    assert.equal(limit(feature, 'founder'), row.elite, `${feature}: Founder = Elite`);
    assert.equal(limit(feature, 'unknown'), row.free, `${feature}: unknown plan = Free`);
  }
});

test('Worker allowances, browser labels and the pricing page all come from the same table', () => {
  for(const t of ['free', 'plus', 'pro', 'elite', 'founder']){
    assert.equal(MANAGED_AI_LIMITS[t], limit('managedAI', t));
    assert.equal(SERVICES.tomtom.perDay[t], limit('liveTravel', t));
    assert.equal(SERVICES.brave.perDay[t], limit('liveSearch', t));
  }
  const p = browserPolicies(), map = { managedAI: 'managedAIRequests', basicAI: 'basicAI', liveTravel: 'liveTravel', liveSearch: 'liveSearch', premiumPdf: 'premiumPdf', nearbyPicks: 'nearbyPicks', matchLikes: 'matchLikes', matchPriority: 'matchPriority', matchRewinds: 'matchRewinds', matchSeeLikes: 'matchSeeLikes' };
  for(const t of ['free', 'plus', 'pro', 'elite', 'founder']) for(const [f, k] of Object.entries(map)) assert.equal(p.USAGE_POLICIES[t][k], limit(f, t), `browser ${t}.${k}`);
  assert.match(p.usageFeatureLabels('pro_m', 'pro').join(' | '), /20 live travel checks .* \/ day/);
  assert.match(p.usageFeatureLabels('free', 'free').join(' | '), /No included live web searches/);
  const html = read('pricing.html'), table = html.slice(html.indexOf('id="planLimits"'), html.indexOf('</table>', html.indexOf('id="planLimits"')));
  const cell = (v) => (v < 0 ? 'Unlimited' : v === 0 ? '—' : String(v));
  for(const [f, label] of [['basicAI', 'Included AI answers'], ['managedAI', 'Premium AI answers'], ['liveTravel', 'Live travel checks'], ['liveSearch', 'Live web searches'], ['premiumPdf', 'Premium PDF exports'], ['nearbyPicks', 'near you" picks'], ['matchLikes', 'RoamWise Match collab likes'], ['matchPriority', 'Priority likes'], ['matchRewinds', 'Rewinds'], ['matchSeeLikes', 'Liked you" revealed']]){
    const row = table.split('<tr>').find(r => r.includes(label)); assert.ok(row, label + ' row');
    const cells = [...row.matchAll(/<td>([^<]*)<\/td>/g)].map(m => m[1]).slice(-4);
    assert.deepEqual(cells, TIER_ORDER.map(t => cell(LIMITS[f][t])), label + ' cells');
  }
  const slide = JSON.parse(read('data/promos.json')).items.find(i => i.id === 'members-live');
  assert.ok(slide && /Elite gets the most/.test(slide.title) && slide.href === '/pricing.html#plan-limits');
});

test('paid providers stay inside their free allowance however many members use them', () => {
  assert.ok(SERVICES.tomtom.providerDailyCap < 2500, 'TomTom free: 2,500 non-tile a day');
  assert.ok(SERVICES.brave.providerMonthlyCap < 1000 && SERVICES.brave.providerDailyCap * 31 >= SERVICES.brave.providerMonthlyCap, 'Brave: ~1,000 a month from the $5 credit');
});

function fakeDB(){
  const rows = new Map();
  return { rows, prepare(sql){ return { bind(...a){ return {
    async first(){ const k = a.slice(0, 3).join('|'); if(/^INSERT/.test(sql)){ rows.set(k, (rows.get(k) || 0) + 1); return { n: rows.get(k) }; } return rows.has(k) ? { n: rows.get(k) } : null; },
    async run(){ const k = a.slice(0, 3).join('|'); if(rows.get(k) > 0) rows.set(k, rows.get(k) - 1); return {}; } }; } }; } };
}

test('Brave monthly cap holds and rolls everything back when reached', async () => {
  const env = { DB: fakeDB() }, date = new Date('2026-11-29T10:00:00Z');
  env.DB.rows.set('2026-11|provider-month|brave', SERVICES.brave.providerMonthlyCap);
  const r = await reserve(env, { service: 'brave', uid: 'e', tier: 'elite', date });
  assert.equal(r.reason, 'provider_cap'); assert.equal(env.DB.rows.get('2026-11-29|u:e|brave'), 0); assert.equal(env.DB.rows.get('2026-11-29|provider|brave'), 0);
});

test('included AI answers: the counter applies the plan limit sent by the Worker, never above 100', async () => {
  const map = new Map();
  const store = { async get(k){ return map.get(k); }, async put(k, v){ if(typeof k === 'object') Object.entries(k).forEach(([a, b]) => map.set(a, b)); else map.set(k, v); }, async transaction(f){ return f(this); } };
  const q = new BasicAIQuota({ storage: store }, { BASIC_AI_ENABLED: 'true' }), uid = 'b'.repeat(64);
  const send = async (b) => (await q.fetch(new Request('https://q/', { method: 'POST', body: JSON.stringify({ uid, ...b }) }))).json();
  assert.equal((await send({ op: 'status', limit: limit('basicAI', 'elite') })).limit, 30);
  assert.equal((await send({ op: 'status', limit: 9999 })).limit, 10, 'out-of-range limit falls back to the safe default');
  assert.equal((await send({ op: 'status' })).limit, 10);
});

test('live web search: Brave is called only for members with allowance left', async () => {
  const calls = [], env = { TUSK_WEB_SEARCH_ENABLED: 'true', BRAVE_SEARCH_API_KEY: 'k', DB: fakeDB() };
  const brave = async () => { calls.push(1); return { available: true, route: 'live-links', hits: [{ title: 't', url: 'https://x.in' }] }; };
  const ask = (tier) => handleTuskWebSearch(new Request('https://w/tusk/search?q=' + encodeURIComponent('latest news uttarakhand road closure today')), env,
    { planOf: async () => (tier === 'anon' ? { uid: '', tier: 'anon' } : { uid: 'u-' + tier, tier }), liveSearch: brave });
  let body = await (await ask('anon')).json(); assert.equal(calls.length, 0); assert.equal(body.liveSearch, 'signin');
  body = await (await ask('free')).json(); assert.equal(calls.length, 0); assert.equal(body.liveSearch, 'upgrade');
  body = await (await ask('pro')).json(); assert.equal(calls.length, 1); assert.equal(body.route, 'live-links'); assert.equal(body.liveSearchesLeft, limit('liveSearch', 'pro') - 1);
});
