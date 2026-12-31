/* Campus shop (31 Dec 2026): tells the ordinary shop scripts to show the campus designs and our picks at student prices.
 * Prices here are for display only and mirror CAMPUS in worker/lib/shop-discount.js (tests/campus-drop.test.mjs keeps them
 * equal); the Worker sets what is charged. After the last day the page falls back to normal prices and drops the code. */
(function () {
  'use strict';
  const ENDS = Date.parse('2027-01-31T23:59:59+05:30'), live = Date.now() <= ENDS;
  const T = (a, b, c, d) => [[25, d], [10, c], [5, b], [1, a]];
  const FIXED = {
    'Classic round-neck tee': T(79900, 74900, 69900, 64900), 'Oversized graphic tee': T(109900, 104900, 99900, 94900),
    'Oversized hoodie': T(214900, 199900, 189900, 179900), 'Black cap': T(74900, 69900, 64900, 59900), 'Black coffee mug (11 oz)': T(49900, 47900, 44900, 42900),
  };
  /* Existing designs chosen for students: bold back prints and travel humour that works outside Kumaon too. */
  const PICKS = ['neon-dreamcode', 'rave-to-rise-buransh', 'slogan-pahadi-perks', 'agni-wolf', 'drop-no-signal-full-vibe', 'slogan-guldaar-mode',
    'storm-caller', 'slogan-bas-2-km-aur', 'slogan-bandar-chashma', 'slogan-dhaba-noodles', 'drop-main-character', 'milky-way-camp'];
  const TYPES = Object.keys(FIXED), design = (p) => p.id.split('--')[0].replace(/^auto-\d{8}-/, '');
  const group = (p) => !!p.auto && !!FIXED[p.type];
  const unit = (p, n) => {
    if (!live || !p.auto) return p.pricePaise;
    const t = FIXED[p.type];
    return t ? Math.min(p.pricePaise, t.find(([min]) => (n || 1) >= min)[1]) : p.pricePaise - Math.floor(p.pricePaise * 0.15 / 100) * 100;
  };
  const shelf = (p) => (p.collection === 'campus' ? 'campus' : p.auto && PICKS.includes(design(p)) && TYPES.includes(p.type) ? 'picks' : '');
  /* Order: the campus tees, then the picks as tees, then mugs, hoodies, caps and the rest. */
  const rank = (p) => { const i = TYPES.indexOf(p.type), k = shelf(p) === 'picks' ? 1 : 0; return (i < 0 ? 9 : [0, 3, 2, 4, 1][i]) * 100 + k * 50 + (k ? PICKS.indexOf(design(p)) : 0); };
  window.RW_SHOP_ONLY = { page: 'campus', first: 16, code: live ? 'KGP27' : '', unit, group, shelf, rank };
  if (!live) {
    const o = document.getElementById('c-offer'); if (o) o.textContent = 'The student offer ended on 31 January 2027. The range is still on sale at the usual price.';
    ['group', 'pass', 'coins'].forEach((id) => { const s = document.getElementById(id); if (s) s.hidden = true; });
  }
})();
