const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');

/* Load shop-plus.js against a tiny stub just to reach S.arrivalWindow. */
function load() {
  const S = {ready: new Promise(() => {}), find: () => null};
  const ctx = {window: {RWShop: S}, document: {getElementById: () => null}, localStorage: {getItem: () => null, setItem() {}}, location: {search: '', origin: ''}, navigator: {}, console, URLSearchParams};
  ctx.window.window = ctx.window;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(root, 'shop/shop-plus.js'), 'utf8'), ctx);
  return S.arrivalWindow;
}

test('arrival window: 3–5 working days to print (no Sundays) + 5–8 days in transit', () => {
  const aw = load(); assert.equal(typeof aw, 'function');
  const w = aw(new Date(2026, 11, 10, 10)); /* Thu 10 Dec 2026 */
  assert.equal(w.early.getDate(), 19); assert.equal(w.early.getMonth(), 11); /* Mon 14 + 5 */
  assert.equal(w.late.getDate(), 24); /* Wed 16 + 8 */
  assert.match(w.festival, /Christmas/);
});

test('arrival window: never promises a festival the latest date misses', () => {
  const aw = load();
  const w = aw(new Date(2026, 11, 14, 10)); /* Mon 14 Dec: latest is after 25 Dec */
  assert.ok(w.late > new Date(2026, 11, 25));
  assert.doesNotMatch(w.festival, /Christmas/);
  assert.match(w.festival, /New Year/);
  const jan = aw(new Date(2027, 0, 2, 10));
  assert.match(jan.festival, /Republic Day/); /* Lohri (13 Jan) would be missed, so it is not claimed */
  const far = aw(new Date(2026, 2, 1, 10)); /* no festival within 4 weeks */
  assert.equal(far.festival, '');
});
