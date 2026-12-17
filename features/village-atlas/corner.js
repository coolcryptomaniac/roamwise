/* Village Corner (home): an endless rail of big photo cards, styled like "Where next?", of Himalayan and
   North-East villages from the Village Atlas, Kumaon and Garhwal first. The card nearest the middle is lit
   (RWRail spotlight) and the rail drifts gently. Tapping a card zooms it into the village popup (popup.js).
   Cards show a licensed, credited photo or a clearly labelled illustration, and a badge when a RoamWise
   partner stay is nearby. ?village=<id> or #village=<id> opens that village directly (Ailon Tusk links).
   Additive: if anything fails, the home page is unchanged. */
(function (W) {
  'use strict';
  var D = W.document, A = W.RWVillageAtlas, PURPOSE = ['all', 'remote-work', 'wedding', 'trek', 'less-visited'];
  var state = { region: W.RWVillageTaste && W.RWVillageTaste.ready() ? 'foryou' : 'kumaon', purpose: 'all', q: '' }, rail = null, root = null, pool = [], total = 0;
  function t(k, v) { return A.t(k, v); }
  function el(tag, cls, text) { return A.el(tag, cls, text); }
  function partnerNear(v) { return W.RWVillagePartners ? W.RWVillagePartners.near(v, { max: 25 }).length : 0; }
  function card(v) {
    var b = el('button', 'rw-vc-card'); b.type = 'button'; b.dataset.id = v.id; b.setAttribute('role', 'listitem');
    var ph = A.photosOf(v)[0], shade = 'linear-gradient(180deg,rgba(0,0,0,.05) 35%,rgba(0,0,0,.78))';
    b.style.backgroundImage = shade + ',' + (ph ? 'url("' + ph.src + '")' : A.svgURI(v, 300, 380));
    if (ph) b.classList.add('has-photo');
    b.setAttribute('aria-label', v.n + ', ' + (v.d || t(v.r)) + ', ' + v.e + ' m. ' + t('tap'));
    var tags = el('span', 'rw-vc-tags');
    v.tags.filter(function (x) { return x !== 'snow' && x !== 'temple'; }).sort(function (a, c) { return (c === state.purpose) - (a === state.purpose); }).slice(0, 2).forEach(function (x) { tags.append(el('i', '', t(x))); });
    b.append(tags);
    if (state.region === 'foryou' && W.RWVillageTaste) { var why = W.RWVillageTaste.why(v); if (why) b.append(el('span', 'rw-vc-why', '✨ ' + t('because', { x: t(why) }))); }
    if (partnerNear(v)) b.append(el('span', 'rw-vc-stay', '🏡 ' + t('stayBadge')));
    b.append(el('strong', 'rw-vc-name', v.n), el('small', 'rw-vc-sub', (v.d || t(v.r)) + ' · ' + t('elev', { e: Number(v.e || 0).toLocaleString('en-IN') })));
    b.addEventListener('click', function () { if (W.RWVillagePopup) W.RWVillagePopup.open(v, b); });
    return b;
  }
  function byPurpose(v) { return state.purpose === 'all' || v.tags.indexOf(state.purpose) >= 0; }
  function match(v, q) {
    if (!q) return true; q = String(q.text != null ? q.text : q).toLowerCase(); if (!q) return true;
    return v.n.toLowerCase().indexOf(q) >= 0 || (v.d || '').toLowerCase().indexOf(q) >= 0 || (v.hi || '').indexOf(q) >= 0;
  }
  function reload() {
    var src = state.region === 'foryou' && W.RWVillageTaste ? A.region('all').then(function (all) { return W.RWVillageTaste.rank(all, 60); }) : A.region(state.region);
    return src.then(function (list) {
      pool = list.filter(byPurpose); total = list.length;
      var shown = pool.filter(function (v) { return match(v, state.q); });
      root.querySelector('.rw-vc-count').textContent = t('count', { m: shown.length.toLocaleString('en-IN'), t: total.toLocaleString('en-IN') });
      root.querySelector('.rw-vc-empty').hidden = shown.length > 0;
      var track = root.querySelector('.rw-vc-track');
      if (!rail) { rail = W.RWRail.create(track, { items: pool, render: card, match: match, pageSize: 12, loop: true }); if (W.RWRail.drift) W.RWRail.drift(track); if (W.RWRail.spotlight) W.RWRail.spotlight(track, 'x'); }
      else rail.setItems(pool);
      rail.setQuery(state.q);
      track.scrollLeft = 0;
    });
  }
  function chips(list, key, cls) {
    var box = el('div', 'rw-vc-chips ' + cls);
    list.forEach(function (x) {
      var b = el('button', x === state[key] ? 'is-on' : '', t(x)); b.type = 'button'; b.dataset.v = x; b.setAttribute('aria-pressed', String(x === state[key]));
      b.addEventListener('click', function () {
        if (W.RWVillageTaste) W.RWVillageTaste.record(key, x);
        state[key] = x; box.querySelectorAll('button').forEach(function (c) { c.classList.toggle('is-on', c.dataset.v === x); c.setAttribute('aria-pressed', String(c.dataset.v === x)); }); reload();
      }); box.append(b);
    });
    return box;
  }
  function build(m) {
    var sec = el('section', 'v v-home rw-vc'); sec.id = 'rwVillageCorner'; sec.setAttribute('aria-label', 'Village Corner');
    var head = el('div', 'rw-vc-head'); head.append(el('small', '', t('kicker')), el('h2', '', t('title', { n: (m.total || 0).toLocaleString('en-IN') })));
    var search = el('input', 'rw-vc-search'); search.type = 'search'; search.placeholder = t('search'); search.setAttribute('aria-label', t('search'));
    search.addEventListener('input', function () { state.q = search.value.trim().slice(0, 40); reload(); });
    var track = el('div', 'rw-vc-track'); track.setAttribute('role', 'list'); track.setAttribute('aria-label', t('kicker'));
    var host = el('a', 'rw-vc-host'); host.href = '/partner/join/?source=village';
    host.append(el('b', '', '🏡'), el('span', '', t('hostShort')), el('em', '', '→'));
    var all = el('a', 'rw-vc-host rw-vc-all'); all.href = '/villages/'; all.append(el('b', '', '🏔️'), el('span', '', t('all')));
    sec.append(head, chips((W.RWVillageTaste && W.RWVillageTaste.ready() ? ['foryou'] : []).concat(A.REGIONS, ['all']), 'region', 'rw-vc-regions'), chips(PURPOSE, 'purpose', 'rw-vc-purpose'), search, el('p', 'rw-vc-count'), track, el('p', 'rw-vc-empty', t('none')), all, host,
      el('p', 'rw-vc-src', 'Villages: GeoNames (CC BY 4.0) · photos: Wikimedia Commons, credited per photo · distances are straight-line.'));
    sec.querySelector('.rw-vc-empty').hidden = true;
    return sec;
  }
  function wanted() {
    var q = '', h = String(W.location.hash || '').match(/^#village=([a-z0-9-]{3,24})$/i);
    try { q = new URLSearchParams(W.location.search).get('village') || ''; } catch (e) { q = ''; }
    q = /^[a-z0-9-]{3,24}$/i.test(q) ? q : ''; return h ? h[1] : q;
  }
  function open(id) {
    return A.byId(id).then(function (v) {
      if (!v || !W.RWVillagePopup) return false;
      var c = root && root.querySelector('.rw-vc-card[data-id="' + id + '"]');
      W.RWVillagePopup.open(v, c); return true;
    }, function () { return false; });
  }
  function mount(m) {
    if (D.getElementById('rwVillageCorner')) return true;
    var anchor = D.getElementById('rwDestRows') || D.getElementById('rwDestinationsRail') || D.getElementById('rwHomeCreators');
    if (!anchor || !W.RWRail || !W.RWVillagePlan || !A) return false;
    root = build(m); anchor.insertAdjacentElement('afterend', root);
    reload().then(function () { var id = wanted(); if (id) open(id); }, function () { root.remove(); root = null; });
    return true;
  }
  function start() {
    if (!A) return;
    A.manifest().then(function (m) {
      if (m.photos) A.loadPhotos().then(function (p) { if (p && rail) rail.setItems(pool); });
      var tries = 0; (function again() { if (!mount(m) && tries++ < 40) W.setTimeout(again, 500); })();
    }).catch(function () { /* offline or not deployed yet: no corner */ });
  }
  W.RWVillageCorner = { start: start, open: open, match: match, scene: A && A.scene, get state() { return state; } };
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', start); else start();
})(window);
