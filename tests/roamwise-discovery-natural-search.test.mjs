import test from 'node:test';
import assert from 'node:assert/strict';
import {publicSearch} from '../worker/lib/roamwise-discovery-catalog.js';

const ids = (q, extra = {}) => publicSearch({q, ...extra}).items.map(i => i.id);

test('listing starter prompt finds Almora stays, not nothing', () => {
  const r = publicSearch({q: 'Find a peaceful RoamWise stay in Almora'});
  assert.ok(r.count >= 1);
  assert.equal(r.items[0].id, 'soulmate-homestay');
  assert.ok(r.items.every(i => i.region.includes('Almora')));
});

test('review prompt with hyphenated brand word still matches', () => {
  assert.ok(ids('Find quiet RoamWise-listed stays in Almora.').includes('milan-heights'));
});

test('place words gate results: Tirthan stay never shown for Almora', () => {
  assert.ok(!ids('peaceful stay Almora').includes('woodbook-the-devine'));
  assert.deepEqual(ids('treehouse in Himachal'), ['woodbook-the-devine']);
});

test('synonyms and plurals', () => {
  assert.deepEqual(ids('team offsite'), ['corporate-offsites']);
  assert.deepEqual(ids('wedding venues'), ['destination-weddings']);
  assert.deepEqual(ids('Ladakh trip'), ['ladakh-signature-itinerary']);
  assert.deepEqual(ids('show me a 6-day Kumaon route from Almora to Munsiyari'), ['kumaon-signature-itinerary']);
});

test('unknown place returns closest options with a clear note, stays first', () => {
  const r = publicSearch({q: 'Nainital'});
  assert.equal(r.count, 0);
  assert.equal(r.fallback, true);
  assert.match(r.note, /Almora/);
  assert.equal(r.items[0].type, 'stay');
});

test('empty query still lists catalogue', () => {
  assert.ok(publicSearch({q: ''}).items.length > 0);
});

import {runCommercePreview, validateCommerceArgs} from '../worker/lib/roamwise-commerce-preview.js';
const fakeShop = async () => new Response(JSON.stringify({checkoutOpen: true, products: Array.from({length: 30}, (_, n) => ({
  id: n === 0 ? 'almora-after-dark-hoodie' : 'item-' + n, name: n === 0 ? 'Almora Hoodie' : (n % 2 ? 'Kids tee ' : 'Mug ') + n,
  type: n % 2 ? 'Kids tee' : 'Mug', description: 'x', pricePaise: 10000, variants: Array.from({length: 20}, (_, v) => ({id: 'v-' + v, label: 'V' + v})), maxQty: 5
}))}), {status: 200});

test('shop browse is compact by default and filterable', async () => {
  const r = await runCommercePreview('browse_roamwise_shop', {}, {}, {shopCatalogue: fakeShop});
  assert.equal(r.products.length, 8);
  assert.equal(r.total_matching, 30);
  assert.ok(r.more);
  assert.equal(r.products[0].variant_count, 20);
  assert.equal(r.products[0].variants.length, 20);
  const kids = await runCommercePreview('browse_roamwise_shop', {q: 'kids', limit: 24}, {}, {shopCatalogue: fakeShop});
  assert.ok(kids.products.every(p => /Kids/.test(p.name)));
  assert.equal(validateCommerceArgs('browse_roamwise_shop', {limit: 99}), false);
  assert.equal(validateCommerceArgs('browse_roamwise_shop', {evil: 1}), false);
});

import {handleRoamwiseMcp} from '../worker/handlers/roamwise-discovery.js';
const mcpCall = async (name, args, deps = {}) => (await (await handleRoamwiseMcp(new Request('https://x/mcp', {method: 'POST', headers: {'Content-Type': 'application/json'},
  body: JSON.stringify({jsonrpc: '2.0', id: 1, method: 'tools/call', params: {name, arguments: args}})}), {}, deps)).json());

test('bad inputs get a plain-language reason, not a bare error', async () => {
  const dates = await mcpCall('quote_roamwise_stay', {listingId: 'milan-heights', checkin: '2026-12-15', checkout: '2026-12-12'});
  assert.equal(dates.result.isError, true);
  assert.match(dates.result.structuredContent.message, /checkout .* must be after checkin/);
  const stay = await mcpCall('quote_roamwise_stay', {listingId: 'taj', checkin: '2026-12-12', checkout: '2026-12-15'});
  assert.match(stay.result.structuredContent.message, /milan-heights/);
  const pin = await mcpCall('quote_roamwise_shop', {items: [{id: 'almora-after-dark-hoodie', variant: 'black-s', qty: 1}], pin: '12345'});
  assert.match(pin.result.structuredContent.message, /six-digit/);
  const type = await mcpCall('search_roamwise', {q: 'x', type: 'hotel'});
  assert.match(type.result.structuredContent.message, /stay/);
  const tool = await mcpCall('delete_booking', {});
  assert.match(tool.error.message, /Unknown tool: delete_booking/);
});

test('wrong shop variant lists the valid variants', async () => {
  const deps = {
    shopQuote: async () => new Response(JSON.stringify({error: 'unknown_product', message: 'One of the items is not available.'}), {status: 400}),
    shopCatalogue: fakeShop,
  };
  const r = await mcpCall('quote_roamwise_shop', {items: [{id: 'almora-after-dark-hoodie', variant: 'black-xxl', qty: 1}], pin: '110001'}, deps);
  const data = r.result.structuredContent;
  assert.equal(data.error, 'unknown_product');
  assert.equal(data.problems[0].problem, 'unknown_variant');
  assert.ok(data.problems[0].valid_variants.includes('v-0'));
});
