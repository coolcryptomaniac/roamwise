import test from 'node:test';
import assert from 'node:assert/strict';
import { PRODUCT_TYPES, PRICING, priceFor, maxDiscountFor, productFromDesign, hotProducts } from '../worker/lib/shop-engine-core.js';

/* Founder rule (3 Dec 2026): a 30% discount still leaves >= 25% profit; maxDiscountFor never goes under 20%;
 * nothing above 300% profit. Re-derive profit here from the published cost table via maxDiscountFor. */
test('every product type: 30% off is safe, premium and best sellers cost more, all prices end in 49 or 99', () => {
  for (const [k, t] of Object.entries(PRODUCT_TYPES)) {
    const std = priceFor(k), prem = priceFor(k, 'premium'), hot = priceFor(k, 'hot');
    assert.equal(t.pricePaise, std, k);
    assert.ok(maxDiscountFor(k, std) >= PRICING.safeDiscount, k + ' standard allows a 30% discount');
    assert.ok(prem > std && hot > prem, k + ' tiers');
    assert.ok(maxDiscountFor(k, hot) >= 0.45, k + ' best sellers can take ~50% off');
    for (const p of [std, prem, hot]) assert.match(String(p / 100), /(49|99)$/, k);
  }
  assert.equal(maxDiscountFor('unknown', 99900), 0);
});

test('prices sit between the floor (no loss at the maximum discount) and the 300% ceiling', () => {
<<<<<<< HEAD
  /* oversized tee: cost Rs 516 (back print only, 5 Dec 2026), 5% GST, 2.36% payment fee */
  const net = (p) => p / 100 * (1 / 1.05 - 0.0236);
  const std = priceFor('oversized-tee'), d = maxDiscountFor('oversized-tee', std);
  assert.ok(net(std * (1 - d)) >= 516 * 1.2 - 1, 'max discount keeps 20% profit');
  assert.ok(net(std * (1 - d - 0.02)) < 516 * 1.2, 'and is the largest such discount (to a whole percent)');
  assert.ok(net(priceFor('oversized-tee', 'hot')) <= 516 * 4, 'under 300% profit');
});

test('the first live order, re-costed one side only: still >= 20% profit at the deepest allowed discount', () => {
  /* Qikink charged Rs 640.52 for RWS-N8WPX3WAK7 incl. a Rs 126 chest badge (+5% GST) that is no longer printed */
  const realCost = 640.52 - 126 * 1.05;
  const std = priceFor('oversized-tee');
  assert.equal(std, 99900, 'oversized tee back to Rs 999');
  const net = (p) => p / 100 * (1 / 1.05 - 0.0236);
  for (const tier of ['standard', 'premium', 'hot']) {
    const p = priceFor('oversized-tee', tier), d = maxDiscountFor('oversized-tee', p);
    assert.ok(net(p * (1 - d)) >= realCost * 1.2, tier + ': no loss, >= 20% profit after the max discount');
  }
=======
  /* oversized tee: cost Rs 645 (5 Dec 2026 real order), 5% GST, 2.36% payment fee */
  const net = (p) => p / 100 * (1 / 1.05 - 0.0236);
  const std = priceFor('oversized-tee'), d = maxDiscountFor('oversized-tee', std);
  assert.ok(net(std * (1 - d)) >= 645 * 1.2 - 1, 'max discount keeps 20% profit');
  assert.ok(net(std * (1 - d - 0.02)) < 645 * 1.2, 'and is the largest such discount (to a whole percent)');
  assert.ok(net(priceFor('oversized-tee', 'hot')) <= 645 * 4, 'under 300% profit');
>>>>>>> origin/main
});

const row = (extras = '') => ({ id: 'auto-20261203-xy', product_type: 'oversized-tee', status: 'live', extras, source: 'curated:founder-art',
  print_url: 'https://x/d/print.png', mockup_url: 'https://x/d/mockup.jpg' });
const blanks = { 'oversized-tee': [{ id: 'black-m', label: 'Black · M', sku: 'UOsMRnHs-Bk-M' }] };

test('tiers: premium designs and this week\'s best sellers', () => {
  assert.equal(productFromDesign(row(), blanks).tier, 'standard');
  const prem = productFromDesign(row('premium'), blanks);
  assert.equal(prem.tier, 'premium'); assert.equal(prem.pricePaise, priceFor('oversized-tee', 'premium'));
  const hot = productFromDesign(row('premium'), blanks, { hot: new Set(['auto-20261203-xy']) });
  assert.equal(hot.tier, 'hot'); assert.equal(hot.pricePaise, priceFor('oversized-tee', 'hot'));
});

test('best sellers need real demand: 3 sales or 40 clicks in 14 days', () => {
  const NOW = Date.parse('2026-12-03T12:00:00Z');
  const ids = hotProducts([{ product_id: 'a', day: '2026-12-01', clicks: 45 }, { product_id: 'b', day: '2026-12-01', clicks: 39 }, { product_id: 'c', day: '2026-11-01', clicks: 500 }],
    { d: { recentUnits: 3 }, e: { recentUnits: 2 } }, NOW);
  assert.deepEqual(ids, ['d', 'a']);
});

test('lifestyle photos: only the ones that show this product type', () => {
  const p = productFromDesign(row('ls-tm,ls-mg,ls-hd'), blanks);
  assert.deepEqual(p.gallery, ['https://x/d/lifestyle-tm.jpg']);
  assert.deepEqual(productFromDesign(row(''), blanks).gallery, []);
});

test('versioned art links: every derived file keeps ?v=, and a redrawn design gets a new Qikink design code', () => {
  const r = (v) => ({ ...row('premium,ph-cp,cap,ls-tm'), print_url: 'https://x/d/print.png' + v, mockup_url: 'https://x/d/mockup.jpg' + v });
  const b2 = { ...blanks, cap: [{ id: 'black-na', label: 'Black cap', sku: 'UBsCap-Bk-NA' }] };
  const a = productFromDesign(r('?v=abc123'), b2, { type: 'cap' });
  assert.equal(a.image, 'https://x/d/mockup-cp.jpg?v=abc123');
  assert.equal(a.variants[0].design.link, 'https://x/d/cap.png?v=abc123');
  const b = productFromDesign(r('?v=def456'), b2, { type: 'cap' });
  assert.notEqual(a.variants[0].design.code, b.variants[0].design.code);
  assert.deepEqual(productFromDesign(r('?v=abc123'), blanks).gallery, ['https://x/d/lifestyle-tm.jpg?v=abc123']);
});
