import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePinLookup, parseZippopotam, handleShopPin } from '../worker/lib/shop-pin.js';

const ALMORA = [{ Status: 'Success', PostOffice: [
  { Name: 'Almora College ED', DeliveryStatus: 'Non-Delivery', District: 'Almora', State: 'Uttarakhand', Circle: 'Uttarakhand' },
  { Name: 'Almora', DeliveryStatus: 'Delivery', District: 'Almora', State: 'Uttarakhand', Circle: 'Uttarakhand' }] }];

test('parsePinLookup: district as city, state in our official spelling', () => {
  assert.deepEqual(parsePinLookup(ALMORA), { city: 'Almora', state: 'Uttarakhand' });
  assert.deepEqual(parsePinLookup([{ Status: 'Success', PostOffice: [{ DeliveryStatus: 'Delivery', District: 'Puri', State: 'Orissa' }] }]), { city: 'Puri', state: 'Odisha' });
  assert.equal(parsePinLookup([{ Status: 'Error', PostOffice: null }]), null);
  assert.equal(parsePinLookup('nonsense'), null);
  assert.deepEqual(parsePinLookup([{ Status: 'Success', PostOffice: [{ District: 'X<script>', State: 'Atlantis' }] }]), { city: 'Xscript', state: '' });
});

test('handleShopPin: rejects bad PINs without calling upstream', async () => {
  let n = 0; const r = await handleShopPin(new Request('https://x/shop/pin/012345'), {}, '012345', { fetchImpl: async () => { n++; }, cache: null });
  assert.equal(r.status, 400); assert.equal(n, 0);
});

test('handleShopPin: relays only city + state, cached; upstream failure returns empty fields', async () => {
  const urls = [];
  const ok = await handleShopPin(new Request('https://x/shop/pin/263601'), {}, '263601', { cache: null, fetchImpl: async (u) => { urls.push(u); return new Response(JSON.stringify(ALMORA)); } });
  assert.deepEqual(await ok.json(), { pin: '263601', city: 'Almora', state: 'Uttarakhand' });
  assert.match(ok.headers.get('Cache-Control'), /max-age=2592000/);
  assert.equal(ok.headers.get('Access-Control-Allow-Origin'), '*');
  assert.deepEqual(urls, ['https://api.postalpincode.in/pincode/263601']);
  const down = await handleShopPin(new Request('https://x/shop/pin/263601'), {}, '263601', { cache: null, fetchImpl: async () => { throw new Error('down'); } });
  assert.deepEqual(await down.json(), { pin: '263601', city: '', state: '' });
  assert.equal(down.headers.get('Cache-Control'), null, 'failures are not cached');
});

test('parseZippopotam: state in our spelling; a town only when every office agrees', () => {
  assert.deepEqual(parseZippopotam({ places: [{ 'place name': 'Almora Ho.', state: 'Uttaranchal' }] }), { city: 'Almora', state: 'Uttarakhand' });
  assert.deepEqual(parseZippopotam({ places: [{ 'place name': 'Connaught Place', state: 'Delhi' }, { 'place name': 'Parliament House S.O', state: 'Delhi' }] }), { city: '', state: 'Delhi' });
  assert.deepEqual(parseZippopotam({ places: [{ 'place name': 'Kasar Devi B.O', state: 'Atlantis' }] }), { city: 'Kasar Devi', state: '' });
  assert.equal(parseZippopotam({ places: [] }), null);
  assert.equal(parseZippopotam({}), null);
  assert.equal(parseZippopotam(null), null);
});

test('handleShopPin: falls back to Zippopotam when India Post is down or empty (17 Dec 2026: live PINs all came back blank)', async () => {
  const urls = [];
  const zip = { 'post code': '263601', places: [{ 'place name': 'Almora Ho.', state: 'Uttaranchal' }] };
  const fetchImpl = async (u) => { urls.push(u); if (u.includes('postalpincode')) throw new Error('down'); return new Response(JSON.stringify(zip)); };
  const r = await handleShopPin(new Request('https://x/shop/pin/263601'), {}, '263601', { cache: null, fetchImpl });
  assert.deepEqual(await r.json(), { pin: '263601', city: 'Almora', state: 'Uttarakhand' });
  assert.deepEqual(urls, ['https://api.postalpincode.in/pincode/263601', 'https://api.zippopotam.us/in/263601']);
  assert.match(r.headers.get('Cache-Control'), /max-age=2592000/);
  const emptyIp = async (u) => new Response(JSON.stringify(u.includes('postalpincode') ? [{ Status: 'Error', PostOffice: null }] : zip));
  const r2 = await handleShopPin(new Request('https://x/shop/pin/263601'), {}, '263601', { cache: null, fetchImpl: emptyIp });
  assert.equal((await r2.json()).state, 'Uttarakhand');
  const notFound = async (u) => new Response('{}', { status: u.includes('zippopotam') ? 404 : 200 });
  const r3 = await handleShopPin(new Request('https://x/shop/pin/999999'), {}, '999999', { cache: null, fetchImpl: notFound });
  assert.deepEqual(await r3.json(), { pin: '999999', city: '', state: '' });
});
