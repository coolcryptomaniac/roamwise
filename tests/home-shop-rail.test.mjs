import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

function load() {
  const win = {}; const ctx = { window: win, document: { readyState: 'complete', getElementById: () => null }, fetch: () => Promise.reject(new Error('x')), navigator: {} };
  vm.runInNewContext(readFileSync(new URL('../js/ui/home-shop-rail.js', import.meta.url), 'utf8'), ctx);
  return win.RWHomeShopRail;
}
const P = (id, o = {}) => ({ id, name: id, image: 'https://x/' + id + '.jpg', pricePaise: 89900, ...o });

test('popular first, then new drops alternating cultural and modern, one card per design, static last', () => {
  const { order } = load();
  const cat = { popular: ['auto-b--hd', 'static-hoodie'], products: [
    P('static-hoodie'), P('static-tote'),
    P('auto-a', { auto: true, collection: 'kumaon' }), P('auto-b', { auto: true, collection: 'kumaon' }),
    P('auto-b--hd', { auto: true, collection: 'kumaon', design: 'auto-b' }),
    P('auto-c', { auto: true, collection: 'modern' }), P('auto-d', { auto: true, collection: 'modern' }),
  ] };
  const out = JSON.parse(JSON.stringify(order(cat)));
  assert.deepEqual(out.map((x) => x.p.id), ['auto-b--hd', 'static-hoodie', 'auto-a', 'auto-c', 'auto-d', 'static-tote']);
  assert.equal(out[0].tag, '🔥 Popular'); assert.equal(out[2].tag, 'New');
});
