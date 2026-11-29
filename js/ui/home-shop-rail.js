/* Home page shop rail (#rwSalesShop): promotes what sells. Order = the Worker's "popular" ranking
 * (purchases weigh 40x clicks, last 14 days lead), then the newest drops, alternating the cultural (Kumaon)
 * and modern lines so both stay visible. One card per design. The static cards in index.html stay when the
 * catalogue cannot be loaded or has fewer than 3 products. Prices shown come from the server catalogue. */
(function () {
  'use strict';
  var API = 'https://roamwise-api.founder-f53.workers.dev';
  var MAX = 12;
  function rupees(p) { return '₹' + Math.round(Number(p || 0) / 100).toLocaleString('en-IN'); }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function order(cat) {
    var products = (cat.products || []).filter(function (p) { return p && p.id && p.image; });
    var byId = {}; products.forEach(function (p) { byId[p.id] = p; });
    var seen = {}, out = [];
    function add(p, tag) {
      var key = p.design || p.id; if (seen[key]) return; seen[key] = 1; out.push({ p: p, tag: tag });
    }
    (cat.popular || []).forEach(function (id) { if (byId[id]) add(byId[id], '🔥 Popular'); });
    var cultural = [], modern = [], other = [];
    products.forEach(function (p) {
      if (!p.auto || p.design) return; // companions show via their design's main product
      (p.collection === 'kumaon' ? cultural : p.collection === 'modern' || p.collection === 'trend' ? modern : other).push(p);
    });
    for (var i = 0; out.length < MAX && (i < cultural.length || i < modern.length || i < other.length); i++) {
      [cultural[i], modern[i], other[i]].forEach(function (p) { if (p && out.length < MAX) add(p, 'New'); });
    }
    products.forEach(function (p) { if (!p.auto && out.length < MAX) add(p, ''); });
    return out.slice(0, MAX);
  }
  function card(x) {
    var a = el('a', 'rw-sales-card'); a.href = '/shop/?buy=' + encodeURIComponent(x.p.id) + '#buy';
    a.setAttribute('data-rw-shop-id', x.p.id);
    var img = el('img'); img.loading = 'lazy'; img.decoding = 'async'; img.src = x.p.image; img.alt = x.p.name; a.append(img);
    var copy = el('span', 'rw-sales-copy');
    if (x.tag) copy.append(el('small', '', x.tag));
    copy.append(el('strong', '', x.p.name));
    copy.append(el('small', '', x.p.auto ? 'Printed on demand · ships in 4–7 days' : (x.p.type || '')));
    copy.append(el('b', '', rupees(x.p.pricePaise) + ' · Buy →'));
    a.append(copy);
    a.addEventListener('click', function () { try { navigator.sendBeacon(API + '/shop/click', JSON.stringify({ id: x.p.id })); } catch (e) { /* ranking only */ } });
    return a;
  }
  function run() {
    var track = document.getElementById('rwSalesShop'); if (!track) return;
    fetch(API + '/shop/catalogue', { credentials: 'omit', cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (cat) {
      if (!cat) return;
      var list = order(cat); if (list.length < 3) return;
      track.replaceChildren.apply(track, list.map(card));
      var h = document.getElementById('rwSalesShopHeading');
      if (h) h.textContent = '🛍️ Shop RoamWise · Kumaon culture & modern drops';
    }).catch(function () { /* static cards stay */ });
  }
  /** @type {any} */ (window).RWHomeShopRail = { order: order };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
})();
