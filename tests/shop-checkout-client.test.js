const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {JSDOM} = require('jsdom');
const root = path.resolve(__dirname, '..');
const API = 'https://roamwise-api.founder-f53.workers.dev';
const ID = 'RWS-ABCDEFGHJK';
const HOODIE = {id: 'auto-20261130-rave-to-hell--hd', name: 'Rave to Hell · Oversized hoodie', type: 'Oversized hoodie', pricePaise: 199900, maxQty: 5,
  image: API + '/media/r2/shop/designs/auto-20261130-rave-to-hell/mockup-hd.jpg', description: 'Back print.', variants: [{id: 'black-m', label: 'Black · M'}]};

function setup({open = true, url = 'https://www.roamwise.co.in/shop/', routes = {}, bag = [{id: HOODIE.id, variant: 'black-m', qty: 1}], buyer = null} = {}) {
  const dom = new JSDOM(fs.readFileSync(path.join(root, 'shop/index.html'), 'utf8'), {url, runScripts: 'outside-only'});
  const w = dom.window, calls = [];
  w.HTMLElement.prototype.scrollIntoView = function() {};
  w.matchMedia = () => ({matches: true});
  w.localStorage.setItem('rwShopBag', JSON.stringify(bag));
  if (buyer) w.localStorage.setItem('rwShopBuyer', JSON.stringify(buyer));
  w.fetch = async (u, o = {}) => {
    const p = u.replace(API, '');
    calls.push({path: p, method: o.method || 'GET', headers: o.headers || {}, body: o.body ? JSON.parse(o.body) : null});
    const r = routes[p] ? routes[p](o) : p === '/shop/catalogue' ? {status: 200, body: {checkoutOpen: open, products: [HOODIE]}} : {status: 404, body: {}};
    return {ok: r.status < 400, status: r.status, json: async () => r.body};
  };
  for (const f of ['catalog.js', 'shop.js', 'checkout.js']) vm.runInContext(fs.readFileSync(path.join(root, 'shop', f), 'utf8'), dom.getInternalVMContext());
  return {dom, d: w.document, calls, w};
}
const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const BUYER = {name: 'Asha Rawat', phone: '9876543210', email: 'asha@example.com', line1: '12 Mall Road', line2: '', pin: '263601', city: 'Almora', state: 'Uttarakhand'};
const QUOTE = () => ({status: 200, body: {ok: true, subtotalPaise: 199900, shippingPaise: 0, totalPaise: 199900, methods: {cashfree: true, upi: true}}});

test('checkout closed: the bag offers a prefilled WhatsApp order and no payment form', async () => {
  const {dom, d} = setup({open: false}); await tick();
  d.getElementById('bag-open').click(); await tick();
  assert.equal(d.getElementById('buy-form').hidden, true);
  assert.match(d.querySelector('#buy-closed a').href, /wa\.me\/919987379730\?text=.*Rave%20to%20Hell/);
  dom.window.close();
});

test('new buyer: every field is checked before anything is sent; bad details never reach the server', async () => {
  const {dom, d, calls} = setup({routes: {'/shop/quote': QUOTE}}); await tick();
  d.getElementById('bag-open').click(); await tick();
  assert.equal(d.getElementById('buy-fields').hidden, false);
  const set = (id, v) => { const el = d.getElementById(id); el.value = v; el.dispatchEvent(new dom.window.Event('input')); };
  set('buy-name', 'A1'); set('buy-phone', '12345'); set('buy-email', 'nope'); set('buy-pin', '063601');
  d.getElementById('buy-form').dispatchEvent(new dom.window.Event('submit', {cancelable: true})); await tick(500);
  assert.equal(calls.filter((c) => c.path === '/shop/order').length, 0);
  assert.equal(calls.filter((c) => c.path === '/shop/quote').length, 0, 'no quote for an invalid PIN');
  assert.ok(d.querySelectorAll('[aria-invalid="true"]').length >= 5);
  dom.window.close();
});

test('returning buyer: saved details give a one-tap "Pay ₹X securely"; UPI order shows the exact amount; no price is sent', async () => {
  const routes = {'/shop/quote': QUOTE,
    '/shop/order': () => ({status: 200, body: {orderId: ID, token: 'tok', method: 'upi', totalPaise: 199900, upi: {pa: 'roamwisepay@ybl', amount: '1999.00', uri: 'upi://pay?pa=roamwisepay%40ybl&am=1999.00'}}})};
  const {dom, d, calls, w} = setup({routes, buyer: BUYER}); await tick();
  d.getElementById('bag-open').click(); await tick(100);
  assert.equal(d.getElementById('buy-saved').hidden, false);
  assert.match(d.getElementById('buy-saved-text').textContent, /Asha Rawat · 12 Mall Road, Almora 263601/);
  assert.match(d.getElementById('buy-summary').textContent, /₹1,999/);
  assert.equal(d.getElementById('buy-pay').textContent, 'Pay ₹1,999 securely');
  d.querySelector('input[name="payMethod"][value="upi"]').checked = true;
  d.getElementById('buy-form').dispatchEvent(new dom.window.Event('submit', {cancelable: true})); await tick(100);
  const order = calls.find((c) => c.path === '/shop/order');
  assert.deepEqual(order.body.items, [{id: HOODIE.id, variant: 'black-m', qty: 1}]);
  assert.equal(order.body.method, 'upi');
  { const { expectedAmountPaise, ...rest } = order.body; // only the quoted total, as a "price changed?" check the server enforces
    assert.equal(JSON.stringify(rest).includes('Paise'), false, 'browser never sends a price'); assert.equal(expectedAmountPaise, 199900); }
  assert.equal(order.body.ship.pin, '263601');
  assert.equal(d.getElementById('buy-upi').hidden, false);
  assert.equal(d.getElementById('buy-upi-amount').textContent, '₹1999.00');
  assert.equal(w.localStorage.getItem('rwShopOrder.' + ID), 'tok');
  assert.equal(w.localStorage.getItem('rwShopBag'), '[]', 'bag cleared after the order');
  dom.window.close();
});

test('a refused quote shows the server message and the pay button stays off', async () => {
  const routes = {'/shop/quote': () => ({status: 400, body: {message: 'We will confirm delivery to this PIN code on WhatsApp before you pay.'}})};
  const {dom, d} = setup({routes, buyer: BUYER}); await tick();
  d.getElementById('bag-open').click(); await tick(100);
  assert.match(d.getElementById('buy-summary').textContent, /confirm delivery/);
  assert.equal(d.getElementById('buy-pay').disabled, true);
  dom.window.close();
});

test('returning from Cashfree checks the status with the stored order token and clears the bag when paid', async () => {
  const routes = {['/shop/order/' + ID + '/status']: () => ({status: 200, body: {status: 'paid', totalPaise: 199900}})};
  const {dom, d, calls, w} = setup({url: 'https://www.roamwise.co.in/shop/?order_id=' + ID, routes});
  w.localStorage.setItem('rwShopOrder.' + ID, 'tok');
  await tick(100);
  const st = calls.find((c) => c.path === '/shop/order/' + ID + '/status');
  assert.equal(st.headers.Authorization, 'Bearer tok');
  assert.match(d.getElementById('buy-orders').textContent, /Order confirmed!/); assert.match(d.getElementById('buy-orders').textContent, /Total paid₹1,999/);
  assert.equal(w.localStorage.getItem('rwShopBag'), '[]');
  dom.window.close();
});

test('PIN autofill: a valid PIN fills empty Town/city and State; a buyer-typed city is never overwritten', async () => {
  const routes = {'/shop/quote': QUOTE, '/shop/pin/263601': () => ({status: 200, body: {pin: '263601', city: 'Almora', state: 'Uttarakhand'}}),
    '/shop/pin/110001': () => ({status: 200, body: {pin: '110001', city: 'Central Delhi', state: 'Delhi'}})};
  const {dom, d, calls} = setup({routes}); await tick();
  d.getElementById('bag-open').click(); await tick();
  const set = (id, v) => { const el = d.getElementById(id); el.value = v; el.dispatchEvent(new dom.window.Event('input')); };
  set('buy-pin', '263601'); await tick(80);
  assert.equal(d.getElementById('buy-city').value, 'Almora');
  assert.equal(d.getElementById('buy-state').value, 'Uttarakhand');
  set('buy-pin', '110001'); await tick(80); /* earlier autofill is refreshed for the new PIN */
  assert.equal(d.getElementById('buy-city').value, 'Central Delhi');
  assert.equal(d.getElementById('buy-state').value, 'Delhi');
  set('buy-city', 'New Delhi'); set('buy-pin', '263601'); await tick(80);
  assert.equal(d.getElementById('buy-city').value, 'New Delhi', 'typed city wins');
  assert.equal(d.getElementById('buy-state').value, 'Uttarakhand');
  assert.ok(calls.every((c) => !c.path.startsWith('/shop/pin/') || c.method === 'GET'));
  dom.window.close();
});

test('PIN autofill: lookup failure leaves the fields for the buyer', async () => {
  const {dom, d} = setup({routes: {'/shop/quote': QUOTE}}); await tick(); /* /shop/pin -> 404 */
  d.getElementById('bag-open').click(); await tick();
  const el = d.getElementById('buy-pin'); el.value = '263601'; el.dispatchEvent(new dom.window.Event('input')); await tick(80);
  assert.equal(d.getElementById('buy-city').value, '');
  assert.equal(d.getElementById('buy-state').value, '');
  dom.window.close();
});
