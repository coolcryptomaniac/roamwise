const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const catalog = require('../shop/catalog.js');
// Run with the repository's jsdom, or a runtime-provided installation during development.
const {JSDOM} = require('jsdom');
const API = 'https://roamwise-api.founder-f53.workers.dev';
const IMG = API + '/media/r2/shop/designs/';
const P = (id, name, type, paise, extra = {}) => ({ id, name: name + ' · ' + type, type, pricePaise: paise, maxQty: 5, image: IMG + id.split('--')[0] + '/mockup.jpg', description: 'An original RoamWise design, printed on demand for you.', collection: 'rave', auto: true, variants: [{ id: 'black-s', label: 'Black · S' }, { id: 'black-m', label: 'Black · M' }], ...extra });
const CAT = { checkoutOpen: true, popular: ['auto-20261130-rave-to-hell'], products: [
  { id: 'almora-after-dark-hoodie', name: 'Almora After Dark', type: 'Unisex oversized hoodie', pricePaise: 199900, maxQty: 5, image: 'https://roamwise.co.in/shop/img/hoodie.jpg', description: 'Our first original.', variants: [{ id: 'black-s', label: 'Black · Size S' }] },
  P('auto-20261130-rave-to-hell', 'Rave to Hell', 'Oversized graphic tee', 89900),
  P('auto-20261130-rave-to-hell--hd', 'Rave to Hell', 'Oversized hoodie', 199900),
  P('auto-20261130-agni-wolf--mg', 'Agni Wolf', 'Black coffee mug (11 oz)', 54900, { collection: 'kumaon', variants: [{ id: 'black-11-oz', label: 'Black · 11 oz' }] }),
  P('auto-20261130-agni-wolf--pc', 'Agni Wolf', 'Glass phone case', 49900, { collection: 'kumaon', variants: [{ id: 'black-iphone-15', label: 'Glass case · iPhone 15' }] }),
  { id: 'evil', name: 'Bad image', type: 'Oversized graphic tee', pricePaise: 100, image: 'https://evil.example/x.jpg', variants: [{ id: 'a', label: 'A' }] },
] };
function setup({ catalogue = { status: 200, body: CAT }, url = 'https://www.roamwise.co.in/shop/' } = {}) {
  const dom = new JSDOM(fs.readFileSync(path.join(root,'shop/index.html'),'utf8'), {url, runScripts:'outside-only'});
  const w = dom.window, calls = [];
  w.HTMLElement.prototype.scrollIntoView = function() {};
  w.matchMedia = () => ({ matches: true });
  w.fetch = async (u, o = {}) => { calls.push({ path: u.replace(API, ''), body: o.body }); const r = u.endsWith('/shop/catalogue') ? catalogue : { status: 404, body: {} }; return { ok: r.status < 400, status: r.status, json: async () => r.body }; };
  for (const f of ['catalog.js','shop.js']) vm.runInContext(fs.readFileSync(path.join(root,'shop',f),'utf8'), dom.getInternalVMContext());
  return { dom, d: w.document, w, calls };
}
const tick = () => new Promise((r) => setTimeout(r, 30));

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

test('storefront: server catalogue, safe images only, categories, search, sort and a featured carousel', async () => {
  const { dom, d } = setup(); await tick();
  const cards = [...d.querySelectorAll('#grid .card')];
  assert.equal(cards.length, 5, 'the product with a non-RoamWise image is dropped');
  assert.ok(!d.querySelector('[data-product-id="evil"]'));
  assert.equal(cards[0].dataset.productId, 'auto-20261130-rave-to-hell', 'popular first');
  assert.match(d.getElementById('count').textContent, /5 items/);
  const cats = [...d.querySelectorAll('#cats button')].map((b) => b.dataset.cat);
  assert.deepEqual(cats, ['all', 'tees', 'hoodies', 'mugs', 'cases']);
  d.querySelector('#cats [data-cat="mugs"]').click();
  assert.deepEqual([...d.querySelectorAll('#grid .card')].map((c) => c.dataset.productId), ['auto-20261130-agni-wolf--mg']);
  d.querySelector('#cats [data-cat="all"]').click();
  d.getElementById('q').value = 'phone'; d.getElementById('q').dispatchEvent(new dom.window.Event('input')); await new Promise((r) => setTimeout(r, 200));
  assert.deepEqual([...d.querySelectorAll('#grid .card')].map((c) => c.dataset.productId), ['auto-20261130-agni-wolf--pc']);
  d.getElementById('q').value = ''; d.getElementById('q').dispatchEvent(new dom.window.Event('input')); await new Promise((r) => setTimeout(r, 200));
  d.getElementById('sort').value = 'low'; d.getElementById('sort').dispatchEvent(new dom.window.Event('change'));
  assert.equal(d.querySelector('#grid .card').dataset.productId, 'auto-20261130-agni-wolf--pc');
  assert.ok(d.querySelectorAll('#slides .slide').length >= 1 && d.querySelector('#slides h1'));
  assert.doesNotMatch(d.body.textContent, /qikink|printify|printrove/i, 'no supplier names');
  dom.window.close();
});

test('product sheet: pick a size, add to bag (kept on this device), and the bag badge counts it', async () => {
  const { dom, d, w } = setup(); await tick();
  d.querySelector('[data-product-id="auto-20261130-rave-to-hell--hd"] .ph').click();
  assert.equal(d.getElementById('pv').hidden, false);
  assert.equal(d.getElementById('pv-name').textContent, 'Rave to Hell');
  assert.ok(d.getElementById('pv-buy').classList.contains('needs-size'), 'size first');
  assert.equal(d.getElementById('pv-add').disabled, true, 'size first');
  d.getElementById('pv-buy').click();
  assert.equal(d.getElementById('pv').hidden, false, 'without a size, Buy now points at the sizes instead of buying');
  assert.ok(d.getElementById('pv-sizes').classList.contains('nudge'));
  assert.equal(JSON.parse(w.localStorage.getItem('rwShopBag') || '[]').length, 0, 'nothing added without a size');
  d.querySelector('#pv-sizes [data-variant="black-m"]').click();
  d.getElementById('pv-plus').click();
  assert.match(d.getElementById('pv-buy').textContent, /₹3,998/);
  d.getElementById('pv-add').click();
  assert.deepEqual(JSON.parse(w.localStorage.getItem('rwShopBag')), [{ id: 'auto-20261130-rave-to-hell--hd', variant: 'black-m', qty: 2 }]);
  assert.equal(d.getElementById('bag-count').textContent, '2');
  dom.window.close();
});

test('one-size products buy straight from the card; the deep link ?buy= opens that product', async () => {
  const { dom, d, w } = setup({ url: 'https://www.roamwise.co.in/shop/?buy=auto-20261130-agni-wolf--mg' }); await tick();
  assert.equal(d.getElementById('pv').hidden, false);
  assert.equal(d.getElementById('pv-name').textContent, 'Agni Wolf');
  d.querySelector('#pv [data-close]').click();
  d.querySelector('[data-product-id="auto-20261130-agni-wolf--mg"] .quick').click();
  assert.equal(d.getElementById('buy').hidden, false, 'bag opens for checkout');
  assert.equal(JSON.parse(w.localStorage.getItem('rwShopBag'))[0].variant, 'black-11-oz');
  dom.window.close();
});

test('offline: the static ready-to-buy catalogue still shows, and ordering goes to WhatsApp', async () => {
  const { dom, d } = setup({ catalogue: { status: 503, body: {} } }); await tick();
  assert.equal(d.querySelectorAll('#grid .card').length, catalog.length);
  assert.match(d.getElementById('count').textContent, /WhatsApp/);
  dom.window.close();
});

test('findability: chip counts, filters kept in the URL, clear filters, and a link opens a filtered view', async () => {
  const { dom, d, w } = setup(); await tick();
  const mugs = d.querySelector('#cats [data-cat="mugs"]');
  assert.match(mugs.textContent, /Mugs & bottles\s*1$/, 'category chip shows its item count');
  mugs.click();
  assert.match(w.location.search, /cat=mugs/, 'filter written to the address bar');
  assert.equal(d.getElementById('clear').hidden, false);
  assert.ok(d.body.classList.contains('rw-focus'), 'a filter switches on the focus view (banners and shelves step aside)');
  assert.match(d.getElementById('all-h').textContent, /Mugs & bottles/, 'the heading names what is being shown');
  d.getElementById('clear').click();
  assert.equal(w.location.search, '');
  assert.equal(d.body.classList.contains('rw-focus'), false, 'clearing filters brings the whole shop back');
  assert.equal(d.getElementById('all-h').textContent, 'Shop the drop');
  assert.equal(d.querySelectorAll('#grid .card').length, 5);
  dom.window.close();
  const two = setup({ url: 'https://www.roamwise.co.in/shop/?cat=mugs' }); await tick();
  assert.deepEqual([...two.d.querySelectorAll('#grid .card')].map((c) => c.dataset.productId), ['auto-20261130-agni-wolf--mg']);
  two.dom.window.close();
});

test('price bands filter and stay in the URL; titles keep "·"; a product links to the same design on other items', async () => {
  const { dom, d, w } = setup(); await tick();
  const under = d.querySelector('#prices [data-price="u600"]');
  assert.ok(under, 'price chips drawn');
  assert.match(under.textContent, /Under ₹600\s*2$/);
  under.click();
  assert.match(w.location.search, /price=u600/);
  assert.deepEqual([...d.querySelectorAll('#grid .card')].map((c) => c.dataset.productId).sort(), ['auto-20261130-agni-wolf--mg', 'auto-20261130-agni-wolf--pc']);
  assert.equal(w.RWShop.find('auto-20261130-agni-wolf--mg').title, 'Agni Wolf', 'only the trailing product type is dropped');
  w.RWShop.openProduct('auto-20261130-rave-to-hell');
  const also = [...d.querySelectorAll('#pv-also [data-also]')].map((b) => b.dataset.also);
  assert.deepEqual(also, ['auto-20261130-rave-to-hell--hd']);
  dom.window.close();
  const two = setup({ url: 'https://www.roamwise.co.in/shop/?price=1500' }); await tick();
  assert.equal(two.d.querySelectorAll('#grid .card').length, 2);
  two.dom.window.close();
});

test('shop extras: carousels, wishlist kept on the device, compare up to 3, shared product links open the sheet', async () => {
  const { dom, d, w } = setup({ url: 'https://www.roamwise.co.in/shop/?p=auto-20261130-rave-to-hell--hd' });
  vm.runInContext(fs.readFileSync(path.join(root, 'shop', 'shop-plus.js'), 'utf8'), dom.getInternalVMContext());
  await tick(); await tick();
  assert.equal(d.getElementById('pv').hidden, false, '?p= opens the product');
  const heart = d.querySelector('.card[data-product-id="auto-20261130-agni-wolf--mg"] .wish');
  heart.click();
  assert.deepEqual(JSON.parse(w.localStorage.getItem('rwShopWish')), ['auto-20261130-agni-wolf--mg']);
  const boxes = [...d.querySelectorAll('.card .cmp input')];
  boxes.slice(0, 4).forEach((b) => { b.checked = true; b.dispatchEvent(new w.Event('change')); });
  assert.equal(boxes.filter((b) => b.checked).length, 3, 'at most 3');
  d.querySelector('#cmp-bar .btn').click();
  assert.equal(d.querySelectorAll('#cmp-sheet .cmp-table tr').length, 8);
  assert.ok(d.querySelector('.media-link[href="/media-shop/"]'), 'link to the media shop');
  dom.window.close();
});

test('show more with promo cards never loops (page froze before): 60 products, two pages, promos every 12', async () => {
  const many = { checkoutOpen: true, popular: [], products: Array.from({ length: 60 }, (_, i) => P('auto-20261130-d' + String(i).padStart(2, '0') + 'x--hd', 'Design ' + i, 'Oversized hoodie', 199900)) };
  const { dom, d, w } = setup({ catalogue: { status: 200, body: many } });
  vm.runInContext(fs.readFileSync(path.join(root, 'shop', 'shop-plus.js'), 'utf8'), dom.getInternalVMContext());
  await tick(); await tick();
  w.requestAnimationFrame = (f) => setTimeout(f, 0);
  assert.equal(d.querySelectorAll('#grid .card[data-product-id]').length, 48);
  d.getElementById('more').click();
  await tick(); await tick();
  assert.equal(d.querySelectorAll('#grid .card[data-product-id]').length, 60);
  assert.equal(d.querySelectorAll('#grid .promo-card').length, 5);
  assert.equal(d.querySelectorAll('#grid .card[data-product-id] .wish').length, 60, 'new cards get hearts too');
  dom.window.close();
});

test('product sheet: offers go in their own box, the + quantity button stays a button', async () => {
  const { dom, d, w } = setup();
  vm.runInContext(fs.readFileSync(path.join(root, 'shop', 'shop-plus.js'), 'utf8'), dom.getInternalVMContext());
  await tick(); await tick();
  w.RWShop.openProduct('auto-20261130-rave-to-hell--hd'); await tick();
  assert.equal(d.getElementById('pv-plus').textContent, '+');
  assert.equal(d.querySelectorAll('#pv-extras .offers li').length, 4);
  assert.equal(d.querySelectorAll('[id="pv-extras"], [id="pv-plus"]').length, 2, 'ids are unique');
  dom.window.close();
});

test('a search typed inside a category falls back to the whole shop and says so (31 Dec 2026)', async () => {
  const { dom, d } = setup(); await tick();
  d.querySelector('#cats [data-cat="mugs"]').click();
  d.getElementById('q').value = 'hoodie'; d.getElementById('q').dispatchEvent(new dom.window.Event('input')); await new Promise((r) => setTimeout(r, 200));
  const ids = [...d.querySelectorAll('#grid .card')].map((c) => c.dataset.productId);
  assert.ok(ids.includes('auto-20261130-rave-to-hell--hd'), 'the hoodie is found although Mugs is the chosen chip');
  assert.equal(d.getElementById('empty').hidden, true, 'no "Nothing matches" page');
  assert.match(d.getElementById('all-h').textContent, /“hoodie” in the whole shop \(none in Mugs & bottles\)/);
  d.getElementById('q').value = 'mug'; d.getElementById('q').dispatchEvent(new dom.window.Event('input')); await new Promise((r) => setTimeout(r, 200));
  assert.doesNotMatch(d.getElementById('all-h').textContent, /whole shop/, 'a match inside the chip stays inside the chip');
  d.getElementById('q').value = 'zzzz'; d.getElementById('q').dispatchEvent(new dom.window.Event('input')); await new Promise((r) => setTimeout(r, 200));
  assert.equal(d.getElementById('empty').hidden, false, 'nothing anywhere still shows the empty state');
  dom.window.close();
});

test('product sheet tells shoppers about the free replacement for damaged or misprinted items', () => {
  const html = fs.readFileSync(path.join(root, 'shop/index.html'), 'utf8');
  assert.match(html, /href="\/refund-policy.html">Free replacement<\/a> if it arrives damaged or misprinted \(tell us within 7 days\)/);
  assert.match(fs.readFileSync(path.join(root, 'refund-policy.html'), 'utf8'), /print defect or damage in transit[^.]*within 7 days of delivery/, 'the promise matches the policy');
});
