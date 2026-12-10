import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePinLookup, handleShopPin } from '../worker/lib/shop-pin.js';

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
