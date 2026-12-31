/* Campus shop (31 Dec 2026): tells the ordinary shop scripts to show one range at its student prices. Prices here are for
 * display only and mirror CAMPUS in worker/lib/shop-discount.js (tests/campus-drop.test.mjs keeps them equal); the Worker
 * sets what is charged. After the last day the page falls back to normal prices and stops filling in the code. */
(function () {
  'use strict';
  const ENDS = Date.parse('2027-01-31T23:59:59+05:30'), live = Date.now() <= ENDS;
  const FIXED = { 'Classic round-neck tee': [[25, 64900], [10, 69900], [5, 74900], [1, 79900]], 'Black coffee mug (11 oz)': [[1, 49900]] };
  const unit = (p, n) => {
    if (!live || !p.auto) return p.pricePaise;
    const t = FIXED[p.type];
    return t ? Math.min(p.pricePaise, t.find(([min]) => (n || 1) >= min)[1]) : p.pricePaise - Math.floor(p.pricePaise * 0.15 / 100) * 100;
  };
  const FIRST = ['Classic round-neck tee', 'Black coffee mug (11 oz)', 'Oversized graphic tee', 'Oversized hoodie'];
  const rank = (p) => { const i = FIRST.indexOf(p.type); return i < 0 ? FIRST.length : i; };
  window.RW_SHOP_ONLY = { col: 'campus', page: 'campus', first: 12, code: live ? 'KGP27' : '', unit, rank };
  if (!live) {
    const o = document.getElementById('c-offer'); if (o) o.textContent = 'The student offer ended on 31 January 2027. The range is still on sale at the usual price.';
    ['group', 'pass'].forEach((id) => { const s = document.getElementById(id); if (s) s.hidden = true; });
  }
})();
