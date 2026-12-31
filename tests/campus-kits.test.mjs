import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CAMPUS, kitsIn } from '../worker/lib/shop-discount.js';
import { MEDIA_PRODUCTS } from '../worker/lib/media-catalogue.js';
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const SHORT = { ct: 'classic-tee', mg: 'mug', cp: 'cap', hd: 'hoodie' };

test('kit prices on the page are what the server charges, and every kit keeps money after its real costs', () => {
  const js = read('campus/kits.js'), html = read('campus/index.html');
  const KITS = new Function('YUGA', 'return ' + js.match(/RW_KITS = (\{[\s\S]*?\n  \});/)[1])('book-yuga-the-silicon-age-compact');
  const bill = { 'classic-tee': [453.6, 220, 0.05], hoodie: [1041.6, 1012, 0.05], cap: [323.4, 120, 0.05], mug: [182.7, 420, 0.18] };
  for (const [id, [parts, rupees]] of Object.entries(KITS)) {
    const need = Object.fromEntries(parts.map(([s, n]) => [SHORT[s] || s, n])), pieces = parts.reduce((t, [s, n]) => t + (SHORT[s] ? n : 0), 0);
    const kit = CAMPUS.kits.find((k) => k.id === id); if (kit) assert.deepEqual({ ...kit.needs }, need, id); else assert.ok(pieces >= 5, id);
    const each = (t) => (CAMPUS.fixed[t] ? CAMPUS.fixed[t].find(([m]) => pieces >= m)[1] / 100 : MEDIA_PRODUCTS.find((p) => p.id === t).pricePaise / 100);
    assert.equal(Object.entries(need).reduce((s, [t, n]) => s + each(t) * n, 0) - (kit ? kit.off / 100 : 0), rupees, id);
    assert.ok(html.includes('data-kit="' + id + '"') && html.includes('₹' + rupees.toLocaleString('en-IN')), id);
    let left = -(kit ? kit.off / 100 : 0), grams = 0; // book: sold at the publisher's list price; its fee and partner share are carried by the merch
    for (const [t, n] of Object.entries(need)) { const p = each(t) * n; if (!bill[t]) { left -= p * 0.1736; continue; } left += p / (1 + bill[t][2]) - p * 0.1736 - bill[t][0] * n; grams += bill[t][1] * n; }
    left -= Math.ceil(grams / 500) * 63.72; assert.ok(left > 0, id + ' leaves Rs ' + left.toFixed(0));
    console.log(id, rupees, 'leaves', left.toFixed(0));
  }
});
test('kits use every piece once and sharing never posts by itself', () => {
  assert.deepEqual(kitsIn({ mug: 1, hoodie: 1 }).map(([k, n]) => [k.id, n]), [['winter-night', 1]]); assert.deepEqual(kitsIn({ mug: 1 }), []);
  const js = read('campus/kits.js'); assert.doesNotMatch(js, /innerHTML|fetch\(/); assert.doesNotMatch(read('campus/index.html').replace(/via=awaaz/g, ''), /\bIIT\b|spring ?fest|awaaz/i);
});
