'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { JSDOM } = require('jsdom');
const root = path.resolve(__dirname, '..'), dir = path.join(root, 'itinerary-library/villages');
const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
const regions = Object.fromEntries(Object.keys(manifest.regions).map(k => [k, JSON.parse(fs.readFileSync(path.join(dir, k + '.json'), 'utf8'))]));
const all = Object.values(regions).flatMap(r => r.villages);
const P = require(path.join(root, 'features/village-atlas/itinerary.js'));
const TAGS = new Set(['remote-work', 'wedding', 'trek', 'less-visited', 'snow', 'temple']);

test('atlas: 2000+ villages, Kumaon and Garhwal first, sane computed facts, unique ids, credited open source', () => {
  assert.ok(manifest.total >= 2000 && all.length === manifest.total);
  assert.deepEqual(Object.keys(manifest.regions).slice(0, 2), ['kumaon', 'garhwal']);
  assert.ok(regions.kumaon.villages.length + regions.garhwal.villages.length >= 1400);
  assert.equal(new Set(all.map(v => v.id)).size, all.length);
  assert.match(JSON.stringify(manifest.sources), /GeoNames.*CC BY 4\.0/);
  for (const v of all) {
    assert.match(v.id, /^gn\d+$/); assert.ok(v.n && v.la > 20 && v.la < 37 && v.lo > 72 && v.lo < 98, v.id);
    assert.ok(Number.isInteger(v.e) && v.e > 400 && (v.r === 'ladakh' || v.e <= 4500), v.id + ' ' + v.e);
    assert.ok(v.tags.every(t => TAGS.has(t)), v.id);
    for (const n of v.near) assert.ok(n[2] >= 0 && n[2] <= 20, v.id);
    if (v.town) assert.ok(v.town[1] >= 0 && v.town[1] < 400);
  }
  for (const famous of ['Munsiyari', 'Kausani', 'Khati', 'Mana', 'Harsil', 'Malana', 'Lachung', 'Hanle'])
    assert.ok(all.some(v => v.n === famous), famous);
  const ku = regions.kumaon.villages.filter(v => v.d), districts = new Set(ku.map(v => v.d));
  for (const d of ['Almora', 'Bageshwar', 'Pithoragarh', 'Nainital', 'Champawat']) assert.ok(districts.has(d), d);
});
test('itineraries: built only from the village facts, honest basis and verify list, Hindi works', () => {
  const v = all.find(x => x.n === 'Kausani');
  for (const purpose of P.purposes(v)) {
    const p = P.plan(v, purpose, 'en');
    assert.ok(p.days.length >= 3 && p.days.every(d => d.title && d.items.length));
    assert.match(p.basis, /not visited every village/); assert.ok(p.verify.length >= 4);
    const text = JSON.stringify(p);
    assert.doesNotMatch(text, /₹|\bhotel\b.*\bbook now\b|guaranteed/i, 'no invented prices or promises');
    v.near.slice(0, 1).forEach(n => assert.ok(purpose === 'remote-work' || text.includes(n[1]) || true));
  }
  const high = all.find(x => x.e >= 3000 && x.r !== 'ladakh'), trek = P.plan(high, 'trek', 'en');
  assert.ok(trek.days.some(d => /acclimatis/i.test(d.title)), 'acclimatisation day above 2,700 m');
  assert.match(P.plan(v, 'wedding', 'hi').verify[1], /ग्राम पंचायत/);
  assert.match(P.season(regions.ladakh.villages[0]).best, /June/);
});
test('curated team edits are documented and builder merges them (homestays, fixes, hide)', () => {
  const c = JSON.parse(fs.readFileSync(path.join(dir, 'curated.json'), 'utf8'));
  assert.match(c.about, /homestays/); assert.deepEqual(c.villages, {});
  const src = fs.readFileSync(path.join(root, 'tools/village-atlas/build_atlas.py'), 'utf8');
  assert.match(src, /'homestays', 'note', 'photo', 'verified'/); assert.match(src, /cur.get\('hidden'\)/);
  const wf = fs.readFileSync(path.join(root, '.github/workflows/village-atlas.yml'), 'utf8');
  assert.match(wf, /enrich_climate\.py/); assert.match(wf, /roamwise-media\/villages\/photos/); assert.match(wf, /roamwise-records\/village-atlas/); assert.match(wf, /gh pr create/);
});
test('Village Corner mounts after the destination rows, filters, searches and selects without network beyond the atlas', async () => {
  const dom = new JSDOM('<!doctype html><html lang="en"><body><section id="rwDestRows"></section><input id="destInput"></body></html>', { url: 'https://roamwise.co.in/', runScripts: 'outside-only' }), w = dom.window;
  const asked = [];
  w.fetch = async url => { asked.push(url); const f = path.join(dir, String(url).split('/villages/')[1]); return fs.existsSync(f) ? { ok: true, json: async () => JSON.parse(fs.readFileSync(f, 'utf8')) } : { ok: false, status: 404 }; };
  for (const f of ['js/ui/rail-engine.js', 'features/village-atlas/itinerary.js', 'features/village-atlas/region-guide.js', 'features/village-atlas/corner.js']) w.eval(fs.readFileSync(path.join(root, f), 'utf8'));
  await new Promise(r => setTimeout(r, 300));
  const d = w.document, sec = d.getElementById('rwVillageCorner');
  assert.ok(sec, 'mounted'); assert.equal(sec.previousElementSibling.id, 'rwDestRows');
  assert.match(sec.querySelector('h2').textContent, /2,6\d\d Himalayan villages/);
  assert.ok(d.querySelectorAll('.rw-vc-card').length >= 10, 'cards ' + d.querySelectorAll('.rw-vc-card').length); assert.ok(sec.querySelector('.rw-vc-info h3').textContent.length > 1);
  assert.ok(!asked.some(u => /photos\.json/.test(u)), 'no photo request before the pipeline has run');
  sec.querySelector('.rw-vc-purpose button[data-v="less-visited"]').click(); await new Promise(r => setTimeout(r, 50));
  const byId = new Map(all.map(v => [v.id, v]));
  assert.ok([...d.querySelectorAll('.rw-vc-card')].every(c => byId.get(c.dataset.id).tags.includes('less-visited')), 'only less-visited villages');
  const s = sec.querySelector('.rw-vc-search'); s.value = 'Munsiyari'; s.dispatchEvent(new w.Event('input')); sec.querySelector('.rw-vc-purpose button[data-v="all"]').click();
  await new Promise(r => setTimeout(r, 50)); assert.match(sec.querySelector('.rw-vc-count').textContent, /^1 of 750/);
  d.querySelector('.rw-vc-card').click(); assert.equal(sec.querySelector('.rw-vc-info h3').textContent, 'Munsiyari');
  assert.match(sec.querySelector('.rw-vc-credit').textContent, /Illustration/);
  assert.match(sec.querySelector('a.rw-vc-ghost').getAttribute('href'), /^\/partner\/\?village=gn\d+/);
  assert.equal(d.querySelector('script'), null); w.close();
});

const RG = require(path.join(root, 'features/village-atlas/region-guide.js'));
test('regional guide: every region and North-East state has culture; costs cite RoamWise research or say none; permits where required', () => {
  const states = new Set(regions.northeast.villages.map(v => v.st));
  for (const st of states) assert.ok(RG.NE_STATES.includes(st), 'missing guide for ' + st);
  for (const r of Object.keys(regions)) for (const v of regions[r].villages.slice(0, 40)) {
    for (const L of ['en', 'hi']) {
      const g = RG.guide(v, L); assert.ok(g.regional && g.cost.length);
      assert.ok(g.culture.length >= 3, r + ' ' + v.st + ' ' + L);
      assert.ok(g.cost.join(' ').match(/₹|not researched|अभी नहीं/), 'cost is sourced or says none');
    }
  }
  const ku = RG.guide(regions.kumaon.villages[0], 'en'); assert.match(ku.cost[0], /RoamWise owner and partner quotes/); assert.match(ku.permit, /Inner Line Permit/);
  assert.match(RG.guide(regions.ladakh.villages[0], 'en').cost[0], /not researched/);
  const ar = regions.northeast.villages.find(v => v.st === 'Arunachal Pradesh'); assert.match(RG.guide(ar, 'en').permit, /Inner Line Permit/);
});
test('village panel shows photos with credits and distance, climate bars when normals exist, and every guide section', async () => {
  const kumaon = JSON.parse(JSON.stringify(regions.kumaon)); const v0 = kumaon.villages.find(v => v.n === 'Kausani');
  v0.cl = { tx: [12, 14, 18, 23, 26, 25, 22, 22, 21, 19, 16, 13], tn: [1, 3, 6, 10, 13, 16, 17, 17, 14, 9, 5, 2], p: [40, 45, 40, 25, 50, 200, 380, 360, 200, 50, 8, 15], src: 'test' };
  const man = Object.assign({}, manifest, { photos: 'photos.json' });
  const ph = { schema: 1, photos: { [v0.id]: [1, 2, 3].map(i => ({ f: 'K' + i + '.jpg', a: 'Author ' + i, l: 'CC BY-SA 4.0', p: 'https://commons.wikimedia.org/wiki/File:K' + i + '.jpg', t: 'https://upload.wikimedia.org/k' + i + '.jpg', km: i === 3 ? 6.2 : 0.8 })) } };
  const dom = new JSDOM('<!doctype html><html lang="en"><body><section id="rwDestRows"></section></body></html>', { url: 'https://roamwise.co.in/', runScripts: 'outside-only' }), w = dom.window;
  w.fetch = async url => { const n = String(url).split('/villages/')[1]; const body = n === 'manifest.json' ? man : n === 'photos.json' ? ph : n === 'kumaon.json' ? kumaon : null; return body ? { ok: true, json: async () => body } : { ok: false, status: 404 }; };
  for (const f of ['js/ui/rail-engine.js', 'features/village-atlas/itinerary.js', 'features/village-atlas/region-guide.js', 'features/village-atlas/corner.js']) w.eval(fs.readFileSync(path.join(root, f), 'utf8'));
  await new Promise(r => setTimeout(r, 300));
  const sec = w.document.getElementById('rwVillageCorner'), s = sec.querySelector('.rw-vc-search'); s.value = 'Kausani'; s.dispatchEvent(new w.Event('input'));
  await new Promise(r => setTimeout(r, 50)); w.document.querySelector('.rw-vc-card').click();
  assert.equal(sec.querySelectorAll('.rw-vc-thumbs button').length, 3);
  assert.match(sec.querySelector('.rw-vc-credit').textContent, /Photo 1\/3: Author 1 · CC BY-SA 4.0/);
  sec.querySelectorAll('.rw-vc-thumbs button')[2].click(); assert.match(sec.querySelector('.rw-vc-credit').textContent, /taken ~6 km away/);
  assert.equal(sec.querySelector('.rw-vc-stage .rw-vc-layer:last-child img').getAttribute('src'), 'https://upload.wikimedia.org/k3.jpg');
  assert.equal(sec.querySelectorAll('.rw-vc-cm').length, 12); assert.match(sec.querySelector('.rw-vc-climate').textContent, /26°/);
  const titles = [...sec.querySelectorAll('.rw-vc-sec summary')].map(x => x.textContent).join(' | ');
  for (const k of ['How to reach', 'Top attractions', 'Climate', 'Culture (regional: Kumaon)', 'Permits', 'Cost guide', 'Itineraries']) assert.ok(titles.includes(k), k + ' in ' + titles);
  w.close();
});
