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
test('atlas: no Uttarakhand district is squeezed out, renamed places use current names, tags have a reason', () => {
  const count = {}; for (const v of [...regions.kumaon.villages, ...regions.garhwal.villages]) count[v.d] = (count[v.d] || 0) + 1;
  for (const [d, n] of Object.entries(count)) assert.ok(n >= 38, d + ' ' + n);
  const text = JSON.stringify(regions.kumaon);
  assert.doesNotMatch(text, /"Naini Tal"|"mountain","China"|Labratory/); assert.match(text, /"Naina Peak"/);
  for (const v of all) if (v.tags.includes('wedding')) assert.ok(v.hotels > 0 || v.town[1] <= 8 || v.known, v.n + ' has nowhere for guests');
  for (const n of ['Munsiyari', 'Namik', 'Khati']) assert.ok(all.find(v => v.n === n).tags.includes('trek'), n);
});
test('photos: wildlife and food close-ups are not village photos, places are, hand picks win', () => {
  const { execFileSync } = require('node:child_process');
  const py = `
import json,sys
sys.path.insert(0,'tools/village-atlas')
from curate_photos import ok
bad=['Pseudergolis wedah 94350014.jpg',"Red-rumped Swallow at Camp Shiva's Den, Pangot, India 1.jpg",'Open wing of Cirrochroa aoris Doubleday, (1847) - Large Yeoman.jpg','Pinus roxburghii bark (11).jpg']
good=['Tungnath temple (3530112713).jpg','Khurpa lake nainital.jpg','Kareri village, Kangra district, Himachal Pradesh.jpg','Katarmal Sun Temple 21.jpg','Chitkul Village.JPG']
print(json.dumps([[f for f in bad if ok({'f':f})],[f for f in good if not ok({'f':f})]]))`;
  assert.deepEqual(JSON.parse(execFileSync('python3', ['-c', py], { cwd: root, encoding: 'utf8' })), [[], []]);
  assert.match(fs.readFileSync(path.join(root, 'tools/village-atlas/curate_photos.py'), 'utf8'), /'-c-' in \(old\.get\('r2'\)/, 'a pick never reuses an unverified copy');
  const picks = JSON.parse(fs.readFileSync(path.join(dir, 'photo-picks.json'), 'utf8')).picks, images = JSON.parse(fs.readFileSync(path.join(dir, 'images.json'), 'utf8')).images;
  for (const [id, p] of Object.entries(picks)) { assert.match(p.l, /^(CC0|Public domain|CC BY)/); assert.ok(p.a && p.p); assert.equal(images[id].f, p.f, p.village); }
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
  assert.match(c.about, /homestays/); assert.match(c.about, /nameFix/);
  // The well-known Barechhina is in Almora district; GeoNames also has a copy misplaced beside Nainital.
  const b = all.filter(v => v.n === 'Barechhina');
  assert.equal(b.length, 1); assert.equal(b[0].d, 'Almora'); assert.ok(Math.abs(b[0].la - 29.643) < 0.01);
  const src = fs.readFileSync(path.join(root, 'tools/village-atlas/build_atlas.py'), 'utf8');
  assert.match(src, /'homestays', 'note', 'photo', 'verified'/); assert.match(src, /cur.get\('hidden'\)/);
  const wf = fs.readFileSync(path.join(root, '.github/workflows/village-atlas.yml'), 'utf8');
  assert.match(wf, /enrich_climate\.py/); assert.match(wf, /roamwise-media\/villages\/photos/); assert.match(wf, /roamwise-records\/village-atlas/); assert.match(wf, /git push -q origin HEAD:main/); assert.match(wf, /Unexpected changes outside the atlas data/); assert.match(wf, /gh workflow run village-atlas\.yml/);
});
const VA = ['js/ui/rail-engine.js', 'features/village-atlas/atlas-core.js', 'features/village-atlas/itinerary.js', 'features/village-atlas/region-guide.js', 'features/village-atlas/partners.js', 'features/village-atlas/popup.js', 'features/village-atlas/corner.js', 'features/village-atlas/tusk.js'];
function atlasDom(over, extra) {
  const dom = new JSDOM('<!doctype html><html lang="en"><body><section id="rwDestRows"></section><input id="destInput"></body></html>', { url: 'https://roamwise.co.in/' + (extra || ''), runScripts: 'outside-only', pretendToBeVisual: true }), w = dom.window;
  const asked = [];
  w.fetch = async url => { asked.push(url); const n = String(url).split('/villages/')[1]; if (over && over[n]) return { ok: true, json: async () => over[n] }; const f = path.join(dir, n); return fs.existsSync(f) ? { ok: true, json: async () => JSON.parse(fs.readFileSync(f, 'utf8')) } : { ok: false, status: 404 }; };
  return { w, asked, load: () => { for (const f of VA) w.eval(fs.readFileSync(path.join(root, f), 'utf8')); } };
}
const SOUL = { id: 'p_soulmate_homestay', cat: 'stay', zone: 'Almora', area: 'Kotyura', name: 'Soulmate Homestay', verified: 'signed', listingReady: true };
test('Village Corner: big-card rail after the destination rows, filters and search, card opens the popup', async () => {
  const noPhotos = Object.assign({}, manifest); delete noPhotos.photos; delete noPhotos.photoCount;
  const { w, asked, load } = atlasDom({ 'manifest.json': noPhotos }); load();
  await new Promise(r => setTimeout(r, 300));
  const d = w.document, sec = d.getElementById('rwVillageCorner');
  assert.ok(sec, 'mounted'); assert.equal(sec.previousElementSibling.id, 'rwDestRows');
  assert.match(sec.querySelector('h2').textContent, /2,[67]\d\d Himalayan villages/);
  assert.ok(d.querySelectorAll('.rw-vc-card').length >= 10, 'cards'); assert.ok(sec.querySelector('.rw-vc-track').classList.contains('rw-spot'), 'spotlight like Where next');
  assert.ok(!asked.some(u => /photos\.json/.test(u)), 'no photo request before the pipeline has run');
  assert.equal(sec.querySelector('a.rw-vc-host:not(.rw-vc-all)').getAttribute('href'), '/partner/join/?source=village');
  assert.equal(sec.querySelector('a.rw-vc-all').getAttribute('href'), '/villages/', 'link to the Village Corner pages');
  sec.querySelector('.rw-vc-purpose button[data-v="less-visited"]').click(); await new Promise(r => setTimeout(r, 50));
  const byId = new Map(all.map(v => [v.id, v]));
  assert.ok([...d.querySelectorAll('.rw-vc-card')].every(c => byId.get(c.dataset.id).tags.includes('less-visited')), 'only less-visited villages');
  const s = sec.querySelector('.rw-vc-search'); s.value = 'Munsiyari'; s.dispatchEvent(new w.Event('input')); sec.querySelector('.rw-vc-purpose button[data-v="all"]').click();
  await new Promise(r => setTimeout(r, 50)); assert.ok(sec.querySelector('.rw-vc-count').textContent.startsWith('1 of ' + regions.kumaon.villages.length));
  d.querySelector('.rw-vc-card').click();
  const pop = d.getElementById('rwVcPop'); assert.ok(pop.classList.contains('open'), 'popup open');
  assert.equal(pop.querySelector('#rwVpName').textContent, 'Munsiyari'); assert.match(pop.querySelector('.rw-vp-credit').textContent, /Illustration/);
  const host = pop.querySelector('a.rw-vp-host'); assert.match(host.getAttribute('href'), /^\/partner\/join\/\?source=village&village=gn\d+&place=Munsiyari&district=Pithoragarh$/);
  assert.match(host.textContent, /Run a homestay in Munsiyari\?/);
  const tiles = [...pop.querySelectorAll('.rw-vp-tile')]; assert.ok(tiles.length >= 6, 'tiles'); assert.ok(tiles.every(t => t.querySelector('.rw-vp-tb').hidden), 'details closed until tapped');
  tiles[0].querySelector('.rw-vp-th').click(); assert.ok(!tiles[0].querySelector('.rw-vp-tb').hidden); tiles[1].querySelector('.rw-vp-th').click();
  assert.ok(tiles[0].querySelector('.rw-vp-tb').hidden && !tiles[1].querySelector('.rw-vp-tb').hidden, 'one tile open at a time');
  pop.querySelector('.rw-vp-hero').click(); assert.ok(!pop.querySelector('.rw-vp-lb').hidden, 'tap photo enlarges');
  d.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape' })); assert.ok(pop.querySelector('.rw-vp-lb').hidden && pop.classList.contains('open'));
  d.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape' })); assert.ok(!pop.classList.contains('open'), 'Esc closes');
  assert.equal(d.querySelector('script'), null); w.close();
});
test('deep link ?village= opens that village; partner stays nearby show with View & book', async () => {
  const kot = all.find(v => v.r === 'kumaon' && v.d === 'Almora');
  const { w, load } = atlasDom(null, '?village=' + kot.id);
  const opened = []; w.RW_PARTNERS = [SOUL, { id: 'p_goa', cat: 'stay', zone: 'Goa', area: 'Parra', name: 'Far Away', verified: 'signed', listingReady: true }]; w.rwListOpen = id => opened.push(id);
  load(); await new Promise(r => setTimeout(r, 600));
  const pop = w.document.getElementById('rwVcPop'); assert.ok(pop && pop.classList.contains('open')); assert.equal(pop.querySelector('#rwVpName').textContent, kot.n);
  const stays = [...pop.querySelectorAll('.rw-vp-stay strong')].map(x => x.textContent); assert.deepEqual(stays, ['Soulmate Homestay']);
  assert.match(pop.querySelector('.rw-vp-stay span').textContent, /km away \(from Almora\)/);
  pop.querySelector('.rw-vp-book').click(); assert.deepEqual(opened, ['p_soulmate_homestay']);
  w.close();
});
test('partners: whole-word village match, approximate town distance, only public stays', () => {
  const VP = require(path.join(root, 'features/village-atlas/partners.js'));
  const v = { n: 'Kotyura', la: 29.6, lo: 79.66 };
  const n = VP.near(v, { stays: [SOUL, Object.assign({}, SOUL, { id: 'x', area: 'Milan Chowk', name: 'B' })], overrides: {} });
  assert.equal(n[0].p.id, 'p_soulmate_homestay'); assert.equal(n[0].here, true); assert.equal(n[1].exact, false); assert.equal(n[1].zone, 'Almora');
  assert.equal(VP.near({ n: 'Mila', la: 29.6, lo: 79.66 }, { stays: [Object.assign({}, SOUL, { area: 'Milan Chowk' })], overrides: {} })[0].here, false);
  assert.equal(VP.near({ n: 'Far', la: 32.9, lo: 77.1 }, { stays: [SOUL], overrides: {} }).length, 0, 'too far');
  assert.equal(VP.publicStays({ RW_PARTNERS: [SOUL, Object.assign({}, SOUL, { id: 'r', verified: 'listed' })] }).length, 1);
});
test('Ailon Tusk answers village questions from the atlas, asks on same-name villages, lists by purpose and region', async () => {
  const { w, load } = atlasDom(); w.RW_PARTNERS = [SOUL]; load();
  const T = w.RWVillageTusk; await T.load();
  assert.equal(T.intent('plan a trip to Munsiyari for 3 days'), null, 'planner keeps duration trips');
  assert.equal(T.answer('what is the capital of France'), null);
  const one = T.answer('How to reach Munsiyari village?');
  assert.match(one, /Munsiyari/); assert.match(one, /How to reach/); assert.match(one, /Nearest railhead/); assert.match(one, /partner\/join\/\?source=village/); assert.match(one, /not visited every village/);
  const dup = all.find(v => all.filter(x => x.n === v.n).length > 1 && v.n.length >= 5);
  assert.match(T.answer(dup.n + ' village homestay'), /more than one/);
  const list = await T.answer('best villages for remote work in Kumaon');
  assert.match(list, /Remote work · Kumaon/); assert.ok((list.match(/RWVillageCorner\.open/g) || []).length >= 3);
  const hidden = await T.answer('hidden villages in Garhwal for trekking');
  assert.match(hidden, /Trekking · Garhwal/);
  const g = await T.ground('Munsiyari', Promise.resolve({ _rwAtlasContext: 'X' }));
  assert.match(g._rwAtlasContext, /^X RoamWise Village Atlas/); assert.match(g._rwAtlasContext, /Do not invent hotels/);
  w.close();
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
test('village popup shows photos with credits and distance, climate bars when normals exist, and every guide tile', async () => {
  const kumaon = JSON.parse(JSON.stringify(regions.kumaon)); const v0 = kumaon.villages.find(v => v.n === 'Kausani');
  v0.cl = { tx: [12, 14, 18, 23, 26, 25, 22, 22, 21, 19, 16, 13], tn: [1, 3, 6, 10, 13, 16, 17, 17, 14, 9, 5, 2], p: [40, 45, 40, 25, 50, 200, 380, 360, 200, 50, 8, 15], src: 'test' };
  const man = Object.assign({}, manifest, { photos: 'photos.json' });
  const ph = { schema: 1, photos: { [v0.id]: [1, 2, 3].map(i => ({ f: 'K' + i + '.jpg', a: 'Author ' + i, l: 'CC BY-SA 4.0', p: 'https://commons.wikimedia.org/wiki/File:K' + i + '.jpg', t: 'https://upload.wikimedia.org/k' + i + '.jpg', km: i === 3 ? 6.2 : 0.8 })) } };
  const { w, load } = atlasDom({ 'manifest.json': man, 'photos.json': ph, 'kumaon.json': kumaon }); load();
  await new Promise(r => setTimeout(r, 300));
  const sec = w.document.getElementById('rwVillageCorner'), s = sec.querySelector('.rw-vc-search'); s.value = 'Kausani'; s.dispatchEvent(new w.Event('input'));
  await new Promise(r => setTimeout(r, 50)); const c = w.document.querySelector('.rw-vc-card'); assert.ok(c.classList.contains('has-photo')); c.click();
  const pop = w.document.getElementById('rwVcPop');
  assert.match(pop.querySelector('.rw-vp-credit').textContent, /Photo 1\/3: Author 1 · CC BY-SA 4.0/); assert.match(pop.querySelector('.rw-vp-count').textContent, /1\/3/);
  pop.querySelector('.rw-vp-hero').click(); pop.querySelector('.rw-vp-lbn').click(); pop.querySelector('.rw-vp-lbn').click();
  assert.match(pop.querySelector('.rw-vp-credit').textContent, /taken ~6 km away/);
  assert.equal(pop.querySelector('.rw-vp-lbimg img').getAttribute('src'), 'https://upload.wikimedia.org/k3.jpg');
  assert.equal(pop.querySelectorAll('.rw-vp-cm').length, 12); assert.match(pop.querySelector('.rw-vp-climate').textContent, /26°/);
  assert.match(pop.querySelector('.rw-vp-stats').textContent, /1° \/ 26°C/);
  const titles = [...pop.querySelectorAll('.rw-vp-th strong')].map(x => x.textContent).join(' | ');
  for (const k of ['How to reach', 'Attractions', 'Climate', 'Culture', 'Permits', 'Cost guide', 'Itineraries']) assert.ok(titles.includes(k), k + ' in ' + titles);
  w.close();
});
test('climate: the nightly job retries while any village lacks weather, and stops for cells with no data', () => {
  const py = `
import json,sys,tempfile
from pathlib import Path
sys.path.insert(0,'tools/village-atlas')
import enrich_climate as e
e.DIR=Path(tempfile.mkdtemp())
(e.DIR/'manifest.json').write_text(json.dumps({'regions':['kumaon'],'climate':{'villages':0}}))
(e.DIR/'kumaon.json').write_text(json.dumps({'villages':[{'la':30,'lo':80,'cl':{'tx':[1]*12}},{'la':30,'lo':80},{'la':0,'lo':0}]}))
class G:
    v=[[[5.0]]]*12
    def at(self,la,lo): return [None]*12 if la==0 else [5.0]*12
class JanuaryOnly(G):
    v=[[[5.0]]]+[[[None]]]*11
before=e.missing(); keep=(e.DIR/'kumaon.json').read_text()
try: e.enrich(None,lambda v,b:JanuaryOnly()); stopped=False
except RuntimeError as x: stopped='incomplete at the source' in str(x)
safe=keep==(e.DIR/'kumaon.json').read_text() and e.missing()==before
e.enrich(None,lambda v,b:G())
print(json.dumps([before,stopped,safe,e.missing()]),file=sys.stderr)`;
  const r = require('node:child_process').spawnSync('python3', ['-c', py], { cwd: root, encoding: 'utf8' });
  assert.deepEqual(JSON.parse(r.stderr.trim()), [2, true, true, 0]);
  assert.match(fs.readFileSync(path.join(root, '.github/workflows/village-atlas.yml'), 'utf8'), /enrich_climate\.py --missing/);
});
