'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { execFileSync } = require('node:child_process');
const { JSDOM } = require('jsdom');
const root = path.resolve(__dirname, '..'), pages = path.join(root, 'villages'), data = path.join(root, 'itinerary-library/villages');
const manifest = JSON.parse(fs.readFileSync(path.join(data, 'manifest.json'), 'utf8'));
const urls = JSON.parse(fs.readFileSync(path.join(pages, 'urls.json'), 'utf8'));
const all = Object.keys(manifest.regions).flatMap(k => JSON.parse(fs.readFileSync(path.join(data, k + '.json'), 'utf8')).villages);
const read = u => fs.readFileSync(path.join(root, u.replace(/^\//, '')), 'utf8');

test('village pages: committed pages match the generator (no drift)', () => {
  const out = execFileSync('python3', ['tools/village-atlas/build_village_pages.py', '--check'], { cwd: root, encoding: 'utf8' });
  assert.match(out, /OK \d+ files/);
});

test('village pages: every village has one unique page, listed in the sitemap', () => {
  assert.equal(Object.keys(urls).length, all.length);
  assert.equal(new Set(Object.values(urls)).size, all.length);
  const sitemap = fs.readFileSync(path.join(pages, 'sitemap.xml'), 'utf8');
  for (const v of all) {
    const u = urls[v.id];
    assert.match(u, new RegExp('^/villages/' + v.r + '/[a-z0-9-]+\\.html$'), v.id);
    assert.ok(sitemap.includes('https://roamwise.co.in' + u), u);
  }
  assert.match(fs.readFileSync(path.join(root, 'robots.txt'), 'utf8'), /Sitemap: https:\/\/roamwise\.co\.in\/villages\/sitemap\.xml/);
});

test('village pages: a famous village page has facts, honest estimates, JSON-LD and actions', () => {
  const v = all.find(x => x.n === 'Kausani');
  const doc = new JSDOM(read(urls[v.id])).window.document;
  assert.match(doc.title, /Kausani/);
  const ld = JSON.parse(doc.querySelector('script[type="application/ld+json"]').textContent);
  const place = [].concat(ld['@graph'] || ld).find(x => /TouristDestination|Place/.test(String(x['@type'])));
  assert.ok(place && place.geo && Math.abs(place.geo.latitude - v.la) < 0.01);
  const text = doc.body.textContent;
  assert.match(text, /estimate/i);
  assert.ok(text.includes(v.e.toLocaleString('en-US')), 'elevation shown');
  assert.ok(doc.querySelector('a[href^="/?village=' + v.id + '"]'), 'open in atlas');
  assert.ok(doc.querySelector('a[href^="https://wa.me/"]'), 'WhatsApp enquiry');
  assert.ok(doc.querySelector('link[rel="canonical"]').href.endsWith(urls[v.id]));
});

test('village pages: hub and region pages link down, go.html only redirects inside /villages/', () => {
  const hub = read('/villages/index.html');
  for (const k of Object.keys(manifest.regions)) assert.ok(hub.includes('/villages/' + k + '/'), k);
  const region = read('/villages/kumaon/index.html');
  assert.ok(region.includes(urls[all.find(v => v.r === 'kumaon').id].split('/').pop()));
  const go = read('/villages/go.html');
  assert.match(go, /noindex/);
  assert.match(go, /indexOf\("\/villages\/"\)===0/);
  const idx = JSON.parse(fs.readFileSync(path.join(pages, 'search-index.json'), 'utf8'));
  assert.ok(Array.isArray(idx) ? idx.length === all.length : Object.keys(idx).length > 0);
});

test('village profile: scores 0-100, month grid of 12, connector index carries page urls', () => {
  const py = `
import json,sys
sys.path.insert(0,'tools/village-atlas')
from village_profile import profile
d=json.load(open('itinerary-library/villages/kumaon.json'))['villages']
bad=[]
for v in d:
    p=profile(v)
    if any(not (0<=s<=100) for _,s,_ in p['best_for']): bad.append(v['id'])
    if v.get('cl') and len(p['months'])!=12: bad.append(v['id'])
print(json.dumps(bad))`;
  assert.deepEqual(JSON.parse(execFileSync('python3', ['-c', py], { cwd: root, encoding: 'utf8' })), []);
  const mcp = JSON.parse(fs.readFileSync(path.join(data, 'mcp/kumaon.json'), 'utf8'));
  const rows = mcp.villages || mcp;
  assert.ok(rows.every(r => r.u && r.u === urls[r.id]));
});

test('languages: every page string exists in English, Hindi, Kumaoni and Garhwali with the same placeholders', () => {
  const py = `
import json,sys,re
sys.path.insert(0,'tools/village-atlas')
from village_i18n import S
bad=[]
for k,v in S.items():
    if set(v)!={'en','hi','kfy','gbm'}: bad.append(k+':langs'); continue
    ph=[sorted(re.findall(r'{(\\\\w+)}',v[l])) for l in ('en','hi','kfy','gbm')]
    if any(p!=ph[0] for p in ph): bad.append(k+':ph')
print(json.dumps(bad))`;
  assert.deepEqual(JSON.parse(execFileSync('python3', ['-c', py], { cwd: root, encoding: 'utf8' })), []);
});

test('languages: the switcher turns a village page into Kumaoni and Garhwali and remembers it', () => {
  const v = all.find(x => x.n === 'Munsiyari');
  const html = read(urls[v.id]).replace(/<script src="\/features[^>]*><\/script>/, '').replace('<script src="/villages/lang.js" defer></script>', '');
  for (const [lang, word] of [['kfy', 'कै लिजी सबन है भल छ'], ['gbm', 'खुणि सबसे बढ़िया च'], ['hi', 'किसके लिए सबसे अच्छा है']]) {
    const dom = new JSDOM(html, { runScripts: 'outside-only', url: 'https://roamwise.co.in' + urls[v.id] + '?lang=' + lang });
    dom.window.eval(read('/villages/lang.js'));
    const doc = dom.window.document;
    assert.equal(doc.documentElement.lang, lang);
    assert.ok(doc.body.textContent.includes(word), lang);
    assert.ok(doc.querySelector('.langbar button[aria-pressed="true"]').dataset.l === lang);
    assert.equal(dom.window.localStorage.getItem('rw-village-lang'), lang);
    const say = doc.getElementById('say');
    assert.ok(say.dataset.kfy && say.dataset.gbm && say.dataset.kfy !== say.dataset.gbm);
  }
});

test('treks: 7-step difficulty and 4-step crowd scales, linked to village pages, filterable', () => {
  const treks = JSON.parse(fs.readFileSync(path.join(pages, 'treks.json'), 'utf8'));
  const D = ['very-easy', 'easy', 'moderate', 'hard', 'difficult', 'very-hard', 'impossible'], C = ['high', 'medium', 'low', 'none'];
  assert.ok(treks.length >= 60);
  for (const d of D) assert.ok(treks.some(t => t.diff === d), d);
  for (const c of C) assert.ok(treks.some(t => t.crowd === c), c);
  const pagesSet = new Set(Object.values(urls));
  for (const t of treks) {
    assert.ok(D.includes(t.diff) && C.includes(t.crowd), t.id);
    if (t.start_url) assert.ok(pagesSet.has(t.start_url), t.id);
    t.villages.forEach(u => assert.ok(pagesSet.has(u), t.id + ' ' + u));
  }
  assert.ok(treks.filter(t => t.start_url).length >= 35, 'most treks start at an atlas village');
  const kh = treks.find(t => t.id === 'pindari-glacier');
  assert.ok(read(kh.start_url).includes('Pindari Glacier'));
  const dom = new JSDOM(read('/villages/treks/index.html'), { runScripts: 'dangerously', url: 'https://roamwise.co.in/villages/treks/' });
  const doc = dom.window.document;
  doc.querySelector('#fd button[data-v="impossible"]').click();
  const shown = [...doc.querySelectorAll('.trek')].filter(c => !c.hidden);
  assert.equal(shown.length, treks.filter(t => t.diff === 'impossible').length);
});

test('voice: recorded Pahari clips exist for every page that links one, and the Listen button plays them', () => {
  let linked = 0;
  for (const v of all) {
    const html = read(urls[v.id]);
    for (const m of html.matchAll(/data-audio-(kfy|gbm)="([^"]+)"/g)) {
      linked++;
      assert.ok(fs.existsSync(path.join(root, m[2])), m[2]);
    }
  }
  assert.ok(linked >= 80, 'trek-base and well-known villages carry recorded clips');
  assert.match(read('/villages/lang.js'), /new Audio\(file\)/);
});

test('open facts: well-known villages link Wikipedia and Wikidata, and say so in JSON-LD', () => {
  const v = all.find(x => x.n === 'Munsiyari');
  const doc = new JSDOM(read(urls[v.id])).window.document;
  assert.ok(doc.querySelector('a[href^="https://en.wikipedia.org/wiki/"]'));
  assert.ok(doc.querySelector('a[href^="https://www.wikidata.org/wiki/Q"]'));
  const ld = JSON.parse(doc.querySelector('script[type="application/ld+json"]').textContent);
  assert.ok(ld.sameAs.some(u => u.startsWith('https://www.wikidata.org/wiki/Q')));
});
