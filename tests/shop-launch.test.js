const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const catalog = require('../shop/catalog.js');
// Run with the repository's jsdom, or a runtime-provided installation during development.
const {JSDOM} = require('jsdom');
function setup() {
  const dom = new JSDOM(fs.readFileSync(path.join(root,'shop/index.html'),'utf8'), {url:'https://www.roamwise.co.in/shop/',runScripts:'outside-only'});
  dom.window.HTMLElement.prototype.scrollIntoView = function() {};
  for (const f of ['catalog.js','shop.js']) vm.runInContext(fs.readFileSync(path.join(root,'shop',f),'utf8'), dom.getInternalVMContext());
  return dom;
}
test('catalogue IDs are unique; only ready-to-buy items reach the live shop', () => {
  assert.equal(new Set(catalog.all.map(p=>p.id)).size,catalog.all.length);
  for(const p of catalog.all) { assert.ok(['wear','travel','style','rave'].includes(p.category)); if(p.live) assert.ok(p.price); else assert.equal(p.price,undefined); }
  assert.ok(catalog.length >= 1 && catalog.length < catalog.all.length);
  for(const p of catalog) {
    assert.equal(p.live,true,p.id); assert.ok(catalog.ready(p),p.id);
    assert.ok(fs.existsSync(path.join(root,p.image)),p.image+' exists');
  }
  for(const p of catalog.all.filter(p=>!p.live)) assert.equal(catalog.ready(p),false,p.id+' (concept) stays hidden');
  assert.equal(catalog.ready({...catalog[0],image:'/shop/img/x.svg'}),false,'placeholder vector art is not a product photo');
  assert.equal(catalog.ready({...catalog[0],description:'Short'}),false,'needs full details');
});
test('the shop renders only ready products, with filters, and never offers concept enquiries', () => {
  const dom=setup(), d=dom.window.document;
  assert.equal(d.querySelectorAll('.product').length,catalog.length);
  assert.equal(d.querySelectorAll('.product.live').length,catalog.length);
  assert.equal(d.querySelectorAll('.product button').length,0,'no "Enquire about this concept" buttons');
  assert.doesNotMatch(d.querySelector('#products').textContent,/Design preview|Not yet for sale|concept/i);
  assert.match(d.querySelector('#count').textContent,/available now/);
  d.querySelector('[data-filter="style"]').click();
  assert.equal(d.querySelectorAll('.product').length,catalog.filter(p=>p.category==='style').length);
  d.querySelector('[data-filter="rave"]').click();
  assert.equal(d.querySelectorAll('.product').length,catalog.filter(p=>p.category==='rave').length);
  dom.window.close();
});
test('customers only see RoamWise branding, not supplier controls', () => {
  const dom=setup(), d=dom.window.document;
  assert.equal(d.querySelector('#provider'), null);
  assert.equal(d.querySelector('#provider-options'), null);
  assert.equal(d.querySelector('#providers'), null);
  assert.doesNotMatch(d.querySelector('#products').textContent,/Qikink|Printrove|Printify/);
  dom.window.close();
});

test('live products show as real cards with price and link to their order section; no supplier names visible', () => {
  const dom=setup(),d=dom.window.document;
  const live=[...d.querySelectorAll('.product.live')];
  assert.equal(live.length,4);
  assert.deepEqual(live.map(c=>c.querySelector('a').getAttribute('href')),['#almora-after-dark','#roamwise-mandala-headband','#roamwise-mandala-tote','#aipan-scarf']);
  assert.match(live[0].textContent,/₹1,999 · Available now/);
  assert.equal(live[0].querySelector('button'),null);
  assert.doesNotMatch(d.documentElement.outerHTML,/qikink|printify|printrove/i);
  dom.window.close();
});
