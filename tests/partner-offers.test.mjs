/* Partner (affiliate) offer engine: catalogue rules, matcher, page cards, Worker counters.
   Files: data/partner-offers.json, js/ui/partner-offers.js, go/index.html, worker/handlers/aff.js. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';
import { handleAff, OFFER_IDS, PLACEMENTS, cleanEvent, cleanOff, cleanCampaign, istDay } from '../worker/handlers/aff.js';

const require = createRequire(import.meta.url);
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const cat = JSON.parse(read('data/partner-offers.json'));
const engine = require('../js/ui/partner-offers.js');
const live = cat.offers.filter((o) => o.status === 'live');

test('catalogue: unique ids, a real https link only on joined programmes, source and date on every row', () => {
  const ids = cat.offers.map((o) => o.id);
  assert.equal(new Set(ids).size, ids.length, 'ids are unique');
  for(const o of cat.offers){
    assert.match(o.id, /^[a-z0-9-]{2,40}$/, o.id);
    assert.ok(['live', 'apply'].includes(o.status), o.id + ' status');
    assert.ok(o.name && o.commission && o.source && /^\d{4}-\d{2}-\d{2}$/.test(o.checked), o.id + ' has name, commission, source, checked');
    if(o.status === 'live'){
      assert.match(o.url, /^https:\/\/[^\s"'<>]+$/, o.id + ' live url');
      assert.ok(o.title && o.text && o.cta && Array.isArray(o.rules) && o.rules.length, o.id + ' copy and rules');
    }else{
      assert.equal(o.url, undefined, o.id + ': a programme that is not joined must not carry a link');
    }
  }
  assert.ok(cat.disclosure.includes('commission'));
});

test('VideoGen is live with the founder link, and its public copy follows the programme rules', () => {
  const v = cat.offers.find((o) => o.id === 'videogen');
  assert.equal(v.status, 'live');
  assert.equal(v.url, 'https://videogen.io/ai-video-generator?fp_ref=roamwise');
  /* VideoGen affiliate guidelines: no plan prices and no income promises in promotional copy */
  const copy = [v.title, v.text, v.cta].join(' ');
  assert.doesNotMatch(copy, /[₹$€]|\b\d+\s?(?:%|per month|\/mo)\b/i);
  assert.doesNotMatch(copy, /\b(?:guarantee|earn|income)\b/i);
});

test('Worker allow-lists match the catalogue', () => {
  assert.deepEqual([...OFFER_IDS].sort(), cat.offers.map((o) => o.id).sort());
  assert.deepEqual([...PLACEMENTS].sort(), Object.keys(cat.placements).sort());
});

test('matcher: shows an offer only when the question is about what it does', () => {
  const top = (q) => (engine.match(q, '', cat)[0] || { offer: {} }).offer.id;
  assert.equal(top('How do I make a reel of my Almora trip?'), 'videogen');
  assert.equal(top('best travel vlog ideas for Kasar Devi'), 'videogen');
  assert.equal(top('can you make a video from my trip photos'), 'videogen');
  assert.equal(top('मेरी ट्रिप की रील कैसे बनाएं'), 'videogen');
  assert.equal(top('show me videos of Almora'), undefined, 'watching is not making');
  assert.equal(top('best homestay in Kasar Devi'), undefined);
  assert.equal(top('weather in Munsiyari tomorrow'), undefined);
  assert.equal(top('ambulance near me, also want to make a reel'), undefined, 'never on an emergency');
  assert.equal(top('payment failed while I edit my video'), undefined, 'never on a payment problem');
  /* programmes that are not joined never match, whatever the question */
  assert.equal(top('which esim for roaming data abroad'), undefined);
  assert.equal(top('travel insurance for nomads'), undefined);
});

test('page context picks a joined offer; link builder only emits known placements and clean campaigns', () => {
  assert.equal(engine.match('', 'memories', cat)[0].offer.id, 'videogen');
  assert.equal(engine.match('', 'checkout', cat).length, 0);
  assert.equal(engine.goUrl('videogen', 'tusk'), '/go/?o=videogen&p=tusk');
  assert.equal(engine.goUrl('videogen', 'javascript:alert(1)'), '/go/?o=videogen&p=direct');
  assert.equal(engine.goUrl('videogen', 'email', 'Dec Newsletter <b>#1</b>'), '/go/?o=videogen&p=email&c=dec-newsletter-b-1-b');
});

test('the /go/ page takes its destination only from the catalogue', () => {
  const html = read('go/index.html');
  assert.doesNotMatch(html, /videogen\.io|fp_ref/i, 'no hard-coded partner link');
  assert.match(html, /liveOffers\(cat\)/);
  assert.match(html, /noindex/);
  assert.doesNotMatch(html, /location\.(?:replace|href)\s*=?\s*\(?\s*(?:q\.get|location\.search)/, 'never redirect to a value from the address bar');
});

test('Spotlight slide and page mounts are wired to the counted link', () => {
  const promos = JSON.parse(read('data/promos.json'));
  const slide = promos.items.find((p) => p.id === 'partner-videogen');
  assert.equal(slide.href, '/go/?o=videogen&p=spotlight');
  assert.equal(slide.badge, 'Partner');
  assert.match(slide.text, /commission/);
  assert.match(read('memories/index.html'), /data-rw-offer="memories"/);
  assert.match(read('nomads/index.html'), /data-rw-offer="nomad"/);
  assert.match(read('index.html'), /js\/ui\/partner-offers\.js/);
  assert.match(read('js/copilot/rich-reply.js'), /RWPartnerOffers\.tuskHTML\(raw,intents\)/);
  /* the Android app ships a bundled copy of the site: the hop page, the catalogue and the banner image must be in it */
  assert.match(read('tools/build-android-www.cjs'), /'go'\]/);
  for(const img of [slide.image, cat.offers.find((o) => o.id === 'videogen').image]){ assert.match(img, /^\/assets\//); assert.ok(readFileSync(new URL('..' + img, import.meta.url)).length > 5000, img); }
});

function browser(html){
  const dom = new JSDOM('<!doctype html><body>' + (html || '') + '</body>', { runScripts: 'outside-only', url: 'https://roamwise.co.in/memories/' });
  const w = dom.window, sent = [];
  w.fetch = (u) => Promise.resolve({ ok: true, json: () => Promise.resolve(String(u).includes('/aff/config') ? { off: w.__off || [] } : cat) });
  Object.defineProperty(w.navigator, 'sendBeacon', { value: (u, blob) => { sent.push([u, blob]); return true; }, configurable: true });
  w.eval(read('js/ui/partner-offers.js'));
  return { w, sent, api: w.RWPartnerOffers };
}

test('browser: a page mount renders a labelled, disclosed, sponsored card and counts one view', async () => {
  const { w, sent, api } = browser('<div data-rw-offer="memories" data-placement="inline"></div><div data-rw-offer="checkout"></div>');
  await api.load(); api.mount();
  const card = w.document.querySelector('[data-rw-offer="memories"] .rw-partner-offer');
  assert.ok(card, 'card rendered');
  const a = card.querySelector('a');
  assert.equal(a.getAttribute('href'), '/go/?o=videogen&p=inline');
  assert.equal(a.getAttribute('rel'), 'sponsored noopener');
  assert.match(card.textContent, /Partner/);
  assert.match(card.textContent, /may earn a commission/);
  assert.equal(w.document.querySelector('[data-rw-offer="checkout"]').hidden, true, 'no offer for an unrelated context');
  assert.equal(sent.length, 1, 'one anonymous view');
  assert.match(sent[0][0], /\/aff\/event$/);
});

test('browser: Tusk card appears only for a matching question, is capped, and "hide" removes it', async () => {
  const { w, api } = browser();
  await api.load();
  assert.equal(api.tuskHTML('weather in Almora', {}), '');
  assert.equal(api.tuskHTML('hello', { smalltalk: 'greet' }), '');
  const first = api.tuskHTML('how to make a travel vlog', {});
  assert.match(first, /rw-partner-offer/);
  assert.match(first, /\/go\/\?o=videogen&amp;p=tusk/);
  assert.match(api.tuskHTML('edit my trip video', {}), /rw-partner-offer/);
  assert.equal(api.tuskHTML('make a reel', {}), '', 'at most two per session');
  const b = browser();
  await b.api.load(); b.api.hide();
  assert.equal(b.api.tuskHTML('how to make a travel vlog', {}), '', 'hidden by the traveller');
  assert.ok(w);
});

test('browser: the remote switch turns a placement off', async () => {
  const dom = browser('<div data-rw-offer="memories"></div>');
  dom.w.__off = ['inline', 'tusk'];
  await dom.api.load(); dom.api.mount();
  assert.equal(dom.w.document.querySelector('.rw-partner-offer'), null);
  assert.equal(dom.api.tuskHTML('how to make a travel vlog', {}), '');
});

/* ---- Worker ---- */
function fakeDB(){
  const rows = new Map();
  return {
    rows,
    prepare(sql){
      return { bind(...a){ return {
        async run(){ const k = a.join('|'); rows.set(k, (rows.get(k) || 0) + 1); return {}; },
        async all(){ return { results: [...rows.entries()].map(([k, n]) => { const [day, offer, placement, kind, campaign] = k.split('|'); return { day, offer, placement, kind, campaign, n }; }).filter((r) => r.day >= a[0]) }; }
      }; }, sql };
    }
  };
}
function fakeCache(){ const m = new Map(); return { match: async (r) => (m.has(r.url) ? new Response(m.get(r.url)) : undefined), put: async (r, res) => { m.set(r.url, await res.text()); } }; }
function fakeKV(){ const m = new Map(); return { m, get: async (k) => m.get(k) || null, put: async (k, v) => { m.set(k, v); } }; }
const ev = (body, type) => new Request('https://w.test/aff/event', { method: 'POST', headers: { 'content-type': type || 'text/plain', 'CF-Connecting-IP': '1.2.3.4' }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const NOW = Date.UTC(2026, 11, 2, 20, 0, 0);   // 3 Dec 01:30 IST

test('Worker: cleaners accept only known offers, placements and kinds', () => {
  assert.deepEqual(cleanEvent({ o: 'VideoGen', p: 'tusk', k: 'click', c: 'Dec Mail!' }), { offer: 'videogen', placement: 'tusk', kind: 'click', campaign: 'dec-mail' });
  assert.equal(cleanEvent({ o: 'evil', p: 'tusk', k: 'click' }), null);
  assert.equal(cleanEvent({ o: 'videogen', p: 'popup', k: 'click' }), null);
  assert.equal(cleanEvent({ o: 'videogen', p: 'tusk', k: 'purchase' }), null);
  assert.equal(cleanEvent(null), null);
  assert.deepEqual(cleanOff(['tusk', 'offer:videogen', 'offer:evil', 'nope', 'tusk', 'all']), ['tusk', 'offer:videogen', 'all']);
  assert.equal(cleanCampaign('<script>'), 'script');
  assert.equal(istDay(NOW), '2026-12-03', 'days are counted in IST');
});

test('Worker: an event becomes one anonymous daily total; bad or oversized bodies are refused', async () => {
  const DB = fakeDB(), cache = fakeCache();
  for(let i = 0; i < 3; i++){
    const r = await handleAff(ev({ o: 'videogen', p: 'spotlight', k: 'click' }), { DB }, 'aff/event', null, { cache, now: NOW });
    assert.deepEqual(await r.json(), { ok: true, counted: true });
  }
  await handleAff(ev({ o: 'videogen', p: 'tusk', k: 'view' }, 'application/json'), { DB }, 'aff/event', null, { cache, now: NOW });
  assert.deepEqual([...DB.rows.entries()], [['2026-12-03|videogen|spotlight|click|', 3], ['2026-12-03|videogen|tusk|view|', 1]]);
  assert.equal((await handleAff(ev({ o: 'unknown', p: 'tusk', k: 'view' }), { DB }, 'aff/event', null, { cache })).status, 400);
  assert.equal((await handleAff(ev('not json'), { DB }, 'aff/event', null, { cache })).status, 400);
  assert.equal((await handleAff(ev(JSON.stringify({ o: 'videogen', p: 'tusk', k: 'view', c: 'x'.repeat(500) })), { DB }, 'aff/event', null, { cache })).status, 400);
  /* no database bound: the click still succeeds for the visitor */
  assert.deepEqual(await (await handleAff(ev({ o: 'videogen', p: 'tusk', k: 'view' }), {}, 'aff/event', null, { cache })).json(), { ok: true, counted: false });
});

test('Worker: per-IP limiter stops counting a flood without failing the visitor', async () => {
  const DB = fakeDB(), cache = fakeCache();
  let counted = 0;
  for(let i = 0; i < 70; i++){ const j = await (await handleAff(ev({ o: 'videogen', p: 'inline', k: 'view' }), { DB }, 'aff/event', null, { cache, now: NOW })).json(); assert.equal(j.ok, true); if(j.counted) counted++; }
  assert.equal(counted, 60);
});

test('Worker: stats and switches are admin only; the public config is cacheable', async () => {
  const DB = fakeDB(), RW_KV = fakeKV(), cache = fakeCache();
  await handleAff(ev({ o: 'videogen', p: 'spotlight', k: 'click' }), { DB }, 'aff/event', null, { cache, now: NOW });
  const deny = { requireAdmin: async () => ({ error: new Response('{}', { status: 401 }) }) };
  const allow = { requireAdmin: async () => ({ uid: 'founder' }), now: NOW };
  const get = (p) => new Request('https://w.test/' + p);
  assert.equal((await handleAff(get('aff/stats'), { DB }, 'aff/stats', null, deny)).status, 401);
  const stats = await (await handleAff(get('aff/stats?days=7'), { DB }, 'aff/stats', null, allow)).json();
  assert.equal(stats.since, '2026-11-27');
  assert.deepEqual(stats.rows, [{ day: '2026-12-03', offer: 'videogen', placement: 'spotlight', kind: 'click', campaign: '', n: 1 }]);
  const post = (b) => new Request('https://w.test/aff/config', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
  assert.equal((await handleAff(post({ off: ['tusk'] }), { RW_KV }, 'aff/config', null, deny)).status, 401);
  assert.deepEqual(await (await handleAff(post({ off: ['tusk', 'bogus'] }), { RW_KV }, 'aff/config', null, allow)).json(), { ok: true, off: ['tusk'] });
  const pub = await handleAff(get('aff/config'), { RW_KV }, 'aff/config', null, {});
  assert.match(pub.headers.get('cache-control'), /max-age=300/);
  assert.deepEqual(await pub.json(), { off: ['tusk'] });
  assert.deepEqual(await (await handleAff(get('aff/config'), {}, 'aff/config', null, {})).json(), { off: [] });
});
