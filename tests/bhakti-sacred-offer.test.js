'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { JSDOM } = require('jsdom');
const root = path.resolve(__dirname, '..');
const MAP = JSON.parse(fs.readFileSync(path.join(root, 'itinerary-library/data/sacred-temples.json'), 'utf8'));
const temples = require(path.join(root, 'features/digital-bhakti/mandir/temples.js'));
const VERIFIED = ['badrinath-kedarnath.gov.in', 'shrikashivishwanath.org', 'srjbtkshetra.org', 'shreekainchimandirtrust.org', 'www.maavaishnodevi.org', 'jksasb.nic.in',
  'somnath.org', 'www.shrimahakaleshwar.mp.gov.in', 'siddhivinayak.org', 'www.shreejagannatha.in', 'www.tirumala.org'];
function engine() {
  delete require.cache[require.resolve(path.join(root, 'features/digital-bhakti/catalog.js'))];
  delete require.cache[require.resolve(path.join(root, 'features/digital-bhakti/sacred-offer.js'))];
  require(path.join(root, 'features/digital-bhakti/catalog.js'));
  return require(path.join(root, 'features/digital-bhakti/sacred-offer.js')).use(MAP);
}

test('sacred map: every temple points to a real mandir of the same deity, official links are only verified https sites, Hindu sites only', () => {
  const ids = new Set();
  for (const t of MAP.temples) {
    assert.ok(!ids.has(t.id), t.id); ids.add(t.id);
    const m = temples.all().find(x => x.id === t.mandir); assert.ok(m, t.id + ' → ' + t.mandir); assert.equal(m.deity, t.deity, t.id);
    if (t.official) assert.ok(VERIFIED.includes(new URL(t.official.url).hostname), t.id + ' unverified ' + t.official.url);
    assert.ok(['pilgrimage', 'city'].includes(t.strength));
  }
  const all = MAP.temples.flatMap(t => t.places).join(' ').toLowerCase();
  for (const other of ['amritsar', 'golden temple', 'bodh gaya', 'ajmer', 'velankanni', 'sarnath', 'palitana']) assert.ok(!all.includes(other), other);
  const presets = fs.readdirSync(path.join(root, 'itinerary-library/presets'));
  MAP.temples.forEach(t => t.presets.forEach(p => assert.ok(presets.includes(p), p)));
});
test('matching: pilgrimage places always, mixed cities only with spiritual intent, no substring false hits', () => {
  const S = engine(), ids = s => S.match(s).map(t => t.id);
  assert.deepEqual(ids('Delhi to Kedarnath, 5 days in May'), ['kedarnath']);
  assert.deepEqual(ids('दिल्ली से केदारनाथ यात्रा').slice(0, 1), ['kedarnath']);
  assert.deepEqual(ids('Varanasi and Ayodhya 4 days').sort(), ['ayodhya-ram', 'kashi-vishwanath']);
  assert.deepEqual(ids('Char Dham: Kedarnath and Badrinath'), ['kedarnath', 'badrinath']);
  assert.deepEqual(ids('Mumbai street food weekend'), []);
  assert.deepEqual(ids('Mumbai temple darshan weekend'), ['siddhivinayak']);
  assert.deepEqual(ids('Jaipur forts and Jaipuri food'), [], 'puri must not match inside Jaipur');
  assert.deepEqual(ids('Kashipur factory visit'), []);
  assert.deepEqual(ids('Golden Temple Amritsar'), []);
  assert.equal(S.match('Nainital lake boating').length, 0); assert.equal(S.match('Nainital and Kainchi Dham darshan')[0].id, 'kainchi');
});
test('offer copy: live catalogue price, honest non-affiliation, official link, deep link to the right mandir', () => {
  const S = engine();
  const k = S.offer(S.find('kedarnath'), 'en');
  assert.match(k.price, /₹300 one-time/); assert.match(k.disclaimer, /not affiliated with Shri Kedarnath/);
  const u = new URL(k.href); assert.equal(u.pathname, '/bhakti/'); assert.equal(u.hash, '#mandir');
  assert.deepEqual([...u.searchParams].sort(), [['deity', 'shiva'], ['for', 'kedarnath'], ['mandir', 'kedar'], ['product', 'bhakti_parthiv']]);
  assert.equal(k.official.url, 'https://badrinath-kedarnath.gov.in/');
  const v = S.offer(S.find('tirupati'), 'hi'); assert.match(v.price, /निःशुल्क/); assert.ok(!new URL(v.href).searchParams.has('product'), 'no Hanuman-specific product for Vishnu');
  assert.match(S.offer(S.find('kainchi'), 'en').price, /₹60/);
  assert.throws(() => S.use({ version: 1, temples: [{ id: 'xx', deity: 'shiva', places: ['x'], official: { url: 'javascript:alert(1)' } }] }), /official link/);
});
function app(extra) {
  const dom = new JSDOM('<!doctype html><html lang="en"><body><div id="results"></div><div id="heroLog"></div></body></html>', { url: 'https://roamwise.co.in/', runScripts: 'outside-only' }), w = dom.window;
  if (extra) extra(w);
  w.fetch = async () => ({ ok: true, json: async () => JSON.parse(JSON.stringify(MAP)) });
  for (const f of ['features/digital-bhakti/catalog.js', 'features/digital-bhakti/sacred-offer.js', 'js/ui/bhakti-offer.js']) w.eval(fs.readFileSync(path.join(root, f), 'utf8'));
  return w;
}
test('planner and Tusk: offer card appears under sacred results once, can be hidden, never on ordinary trips', async () => {
  const w = app(), d = w.document;
  d.getElementById('results').innerHTML = '<div class="card"><div class="card-name">🇮🇳 Kedarnath</div><div class="card-ctry">India • Uttarakhand</div></div><div class="card"><div class="card-name">Goa</div></div>';
  d.getElementById('heroLog').innerHTML = '<div data-who="me">Plan Delhi to Kedarnath for my parents</div><div data-who="tusk">Here is a gentle 6-day plan…</div><div data-who="me">and Goa after?</div><div data-who="tusk">Goa in December is lovely.</div>';
  await w.RWBhaktiOffer.scan();
  const cards = d.querySelectorAll('.rw-bhakti-offer');
  assert.equal(cards.length, 2, 'one on the Kedarnath result, one on the Tusk answer — none for Goa');
  assert.match(cards[0].textContent, /₹300/); assert.match(cards[0].textContent, /not affiliated/);
  assert.equal(cards[0].querySelector('.rw-bhakti-go').getAttribute('href').startsWith('https://roamwise.co.in/bhakti/?'), true);
  assert.equal(cards[0].querySelector('.rw-bhakti-note a').getAttribute('rel'), 'noopener noreferrer');
  await w.RWBhaktiOffer.scan(); assert.equal(d.querySelectorAll('.rw-bhakti-offer').length, 2, 'idempotent');
  cards[1].querySelector('.rw-bhakti-x').click(); assert.equal(w.sessionStorage.getItem('rw_bhakti_hide_kedarnath'), '1');
  assert.equal(d.querySelector('script'), null);
});
test('Play Store build shows no outside purchase offers', async () => {
  const w = app(win => { win.PLAY_MODE = true; }), d = w.document;
  assert.equal(w.RWBhaktiOffer, undefined);
  d.getElementById('results').innerHTML = '<div class="card"><div class="card-name">Kedarnath</div></div>';
  await new Promise(r => setTimeout(r, 400)); assert.equal(d.querySelectorAll('.rw-bhakti-offer').length, 0);
});
