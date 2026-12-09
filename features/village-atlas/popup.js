/* Village popup: tapping a village card zooms that card into a full-screen sheet. Big photo (tap to enlarge
   into a swipeable lightbox), quick-fact chips, RoamWise partner stays nearby, and the details as tiles that
   open one at a time (reach, attractions, climate, culture, permits, cost, itineraries) so nothing floods the
   screen. A highlighted "list your homestay" card goes to the real sign-up page, pre-filled with the village.
   Facts come only from the atlas (RWVillagePlan, RWRegionGuide); partners only from public stays. */
(function (W) {
  'use strict';
  var D = W.document, A = W.RWVillageAtlas, pop = null, cur = null, idx = 0, timer = 0, lastFocus = null, lb = null;
  function t(k, v) { return A.t(k, v); }
  function el(tag, cls, text) { return A.el(tag, cls, text); }
  function motionOk() { return !(W.matchMedia && W.matchMedia('(prefers-reduced-motion: reduce)').matches); }
  function isOpen() { return !!pop && pop.classList.contains('open'); }
  function ensure() {
    if (pop) return pop;
    pop = el('div', 'rw-vp'); pop.id = 'rwVcPop'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-modal', 'true'); pop.setAttribute('aria-labelledby', 'rwVpName');
    pop.append(el('div', 'rw-vp-sheet'));
    pop.addEventListener('click', function (e) { if (e.target === pop) close(); });
    D.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || !isOpen()) return;
      if (lb && !lb.hidden) { lb.hidden = true; return; } close();
    });
    D.body.appendChild(pop); return pop;
  }
  function layer(v, ph) {
    var L = el('div', 'rw-vp-layer');
    if (ph) { var img = el('img'); img.src = ph.src; img.alt = v.n; img.decoding = 'async'; img.onerror = function () { L.innerHTML = A.scene(v, 1200, 800); }; L.append(img); }
    else L.innerHTML = A.scene(v, 1200, 800);
    return L;
  }
  function show(k) {
    var v = cur, list = A.photosOf(v), stage = pop.querySelector('.rw-vp-stage'); if (!stage) return;
    idx = list.length ? (k + list.length) % list.length : 0;
    stage.append(layer(v, list[idx] || null));
    W.setTimeout(function () { while (stage.children.length > 1) stage.removeChild(stage.firstElementChild); }, 900);
    var c = pop.querySelector('.rw-vp-credit'); c.textContent = '';
    var ph = list[idx];
    if (ph) {
      c.append(D.createTextNode(t('photo') + ' ' + (idx + 1) + '/' + list.length + ': ')); var a = el('a', '', ph.credit); a.href = ph.page || ph.src; a.target = '_blank'; a.rel = 'noopener noreferrer'; c.append(a);
      if (ph.km != null && ph.km > 1.5) c.append(D.createTextNode(' · ' + t('away', { k: Math.round(ph.km) })));
    } else c.textContent = t('illus');
    var n = pop.querySelector('.rw-vp-count'); if (n) n.textContent = (list.length ? (idx + 1) + '/' + list.length + '  ' : '') + '⤢';
  }
  /* Lightbox: the current photo (or the illustration) fills the screen; arrows, swipe and Esc. */
  function lightbox() {
    var v = cur, list = A.photosOf(v);
    if (!lb) {
      lb = el('div', 'rw-vp-lb'); lb.setAttribute('role', 'dialog'); lb.setAttribute('aria-label', t('photo'));
      var x = el('button', 'rw-vp-lbx', '✕'), p = el('button', 'rw-vp-lbp', '‹'), n = el('button', 'rw-vp-lbn', '›');
      [x, p, n].forEach(function (b) { b.type = 'button'; }); x.setAttribute('aria-label', t('close'));
      x.addEventListener('click', function () { lb.hidden = true; });
      p.addEventListener('click', function () { paintLb(idx - 1); }); n.addEventListener('click', function () { paintLb(idx + 1); });
      var sx = null; lb.addEventListener('pointerdown', function (e) { sx = e.clientX; });
      lb.addEventListener('pointerup', function (e) { if (sx != null && Math.abs(e.clientX - sx) > 40) paintLb(idx + (e.clientX < sx ? 1 : -1)); sx = null; });
      lb.append(el('div', 'rw-vp-lbimg'), el('p', 'rw-vp-lbcap'), x, p, n); pop.append(lb);
    }
    lb.querySelector('.rw-vp-lbp').hidden = lb.querySelector('.rw-vp-lbn').hidden = list.length < 2;
    lb.hidden = false; paintLb(idx);
  }
  function paintLb(k) {
    var v = cur, list = A.photosOf(v), box = lb.querySelector('.rw-vp-lbimg'); box.textContent = '';
    if (list.length) { idx = (k + list.length) % list.length; var img = el('img'); img.src = list[idx].src; img.alt = v.n; box.append(img); lb.querySelector('.rw-vp-lbcap').textContent = v.n + ' · ' + (idx + 1) + '/' + list.length + ' · ' + list[idx].credit; show(idx); }
    else { box.innerHTML = A.scene(v, 1200, 800); lb.querySelector('.rw-vp-lbcap').textContent = v.n + ' · ' + t('illus'); }
  }
  function stat(icon, label, value) { var s = el('div', 'rw-vp-stat'); s.append(el('b', '', icon), el('small', '', label), el('strong', '', value)); return s; }
  function ul(items, cls) { var u = el('ul', cls || 'rw-vp-list'); items.forEach(function (x) { u.append(el('li', '', x)); }); return u; }
  function climate(v, plan) {
    var box = el('div');
    if (v.cl) {
      var chart = el('div', 'rw-vp-climate'), maxP = Math.max.apply(null, v.cl.p.concat([50])), M = t('months');
      for (var m = 0; m < 12; m++) {
        var col = el('div', 'rw-vp-cm'), bar = el('i'); bar.style.height = Math.max(3, Math.round(v.cl.p[m] / maxP * 64)) + 'px'; bar.title = t('rain') + ' ' + v.cl.p[m] + ' mm';
        col.append(el('b', '', v.cl.tx[m] + '°'), el('small', '', v.cl.tn[m] + '°'), bar, el('span', '', M.charAt(m)));
        col.setAttribute('aria-label', M.charAt(m) + ': ' + t('hi') + ' ' + v.cl.tx[m] + '°C, ' + t('lo') + ' ' + v.cl.tn[m] + '°C, ' + t('rain') + ' ' + v.cl.p[m] + ' mm'); chart.append(col);
      }
      box.append(chart);
    } else box.append(el('p', 'rw-vp-note', t('noclimate')));
    box.append(ul([t('best') + ': ' + plan.season.best, t('avoid') + ': ' + plan.season.avoid]));
    if (v.cl) box.append(el('p', 'rw-vp-note', t('clsrc')));
    return box;
  }
  function plans(v, pick) {
    var P = W.RWVillagePlan, purposes = P.purposes(v), box = el('div'), tabs = el('div', 'rw-vp-tabs'), body = el('div', 'rw-vp-plan');
    function paint(p) {
      tabs.querySelectorAll('button').forEach(function (b) { b.classList.toggle('is-on', b.dataset.p === p); b.setAttribute('aria-pressed', String(b.dataset.p === p)); });
      var plan = P.plan(v, p, A.lang()); body.textContent = ''; body.append(el('h4', '', plan.title));
      var ol = el('ol', 'rw-vp-days'); plan.days.forEach(function (d) { var li = el('li'); li.append(el('b', '', t('d', { n: d.day }) + ' · ' + d.title), el('span', '', d.items.join(' · '))); ol.append(li); });
      var ver = el('details', 'rw-vp-verify'); ver.append(el('summary', '', t('verify')), ul(plan.verify)); body.append(ol, ver);
    }
    purposes.forEach(function (p) { var b = el('button', '', t(p)); b.type = 'button'; b.dataset.p = p; b.addEventListener('click', function (e) { e.stopPropagation(); paint(p); }); tabs.append(b); });
    box.append(tabs, body); paint(pick || purposes[0]); return box;
  }
  /* Dynamic itinerary: if the trip starts today, which days does the live forecast affect, and the plan B. */
  function liveNotes(box, data) {
    if (!box || !W.RWLive) return;
    var notes = W.RWLive.planNotes(data, 0), n = el('div', 'rw-vp-livenote');
    if (!notes.length) n.append(el('p', '', '✅ Live check: the next 5 days look clear for this plan.'));
    else {
      n.append(el('b', '', '⚡ Live check if you start today'));
      notes.forEach(function (x) { var p = el('p'); p.append(el('strong', '', t('d', { n: x.day }) + ': ' + x.text), D.createTextNode(' → ' + x.planB)); n.append(p); });
    }
    box.insertBefore(n, box.firstChild);
  }
  function tile(icon, title, teaser, body) {
    var tl = el('div', 'rw-vp-tile'), head = el('button', 'rw-vp-th'), panel = el('div', 'rw-vp-tb');
    head.type = 'button'; head.setAttribute('aria-expanded', 'false');
    head.append(el('b', 'rw-vp-ti', icon), el('strong', '', title), el('small', '', teaser || t('tap')), el('i', 'rw-vp-tc', '+'));
    panel.hidden = true; panel.append(body); tl.append(head, panel);
    head.addEventListener('click', function () {
      var open = !tl.classList.contains('is-open');
      pop.querySelectorAll('.rw-vp-tile.is-open').forEach(function (o) { o.classList.remove('is-open'); o.querySelector('.rw-vp-tb').hidden = true; o.querySelector('.rw-vp-th').setAttribute('aria-expanded', 'false'); });
      if (open) { tl.classList.add('is-open'); panel.hidden = false; head.setAttribute('aria-expanded', 'true'); if (tl.scrollIntoView) W.setTimeout(function () { tl.scrollIntoView({ behavior: motionOk() ? 'smooth' : 'auto', block: 'nearest' }); }, 60); }
    });
    return tl;
  }
  function photoOfStay(p) {
    var src = p.photos && p.photos[0] && (p.photos[0].src || p.photos[0]);
    if (typeof W.rwListingPhotoUrl === 'function') src = W.rwListingPhotoUrl(src);
    else if (!/^assets\/property-photos\/[a-z0-9-]+\.(?:jpg|jpeg|png|webp)$/i.test(String(src || ''))) src = '';
    return src ? (/^https:/.test(src) ? src : '/' + src) : '';
  }
  function stays(v) {
    var near = W.RWVillagePartners ? W.RWVillagePartners.near(v) : [], ids = near.map(function (x) { return x.p.id; });
    var curated = (v.homestays || []).filter(function (h) { return h && h.name && ids.indexOf(h.partnerId) < 0; });
    if (!near.length && !curated.length) return null;
    var sec = el('section', 'rw-vp-stays'); sec.append(el('h3', '', '🏡 ' + t('stayT')));
    var row = el('div', 'rw-vp-stayrow');
    near.forEach(function (x) {
      var c = el('div', 'rw-vp-stay'), ph = photoOfStay(x.p), img = el('div', 'rw-vp-stayimg');
      if (ph) img.style.backgroundImage = 'url("' + ph + '")';
      var b = el('button', 'rw-vp-book', t('book')); b.type = 'button';
      b.addEventListener('click', function () { if (!W.RWVillagePartners.open(x.p)) W.location.href = '/stays/'; });
      c.append(img, el('strong', '', x.p.name), el('small', '', W.RWVillagePartners.tier(x.p)), el('span', '', x.here ? t('stayHere') : t('stayNear', { k: x.km, z: x.zone || x.p.zone || x.p.area || '' })), b);
      row.append(c);
    });
    curated.forEach(function (h) { var c = el('div', 'rw-vp-stay is-noted'); c.append(el('div', 'rw-vp-stayimg'), el('strong', '', h.name), el('small', '', t('curated')), el('span', '', t('unverified'))); row.append(c); });
    sec.append(row); return sec;
  }
  function host(v) {
    var box = el('a', 'rw-vp-host'); box.href = A.hostLink(v);
    box.append(el('b', 'rw-vp-hosti', '🏡'), el('strong', '', t('hostT', { n: v.n })), el('span', '', t('hostB')), el('em', '', t('hostGo')));
    return box;
  }
  function render(v) {
    var sheet = pop.querySelector('.rw-vp-sheet'), P = W.RWVillagePlan, G = W.RWRegionGuide, list = A.photosOf(v);
    var plan = P.plan(v, P.purposes(v)[0], A.lang()), g = G ? G.guide(v, A.lang()) : null;
    sheet.textContent = ''; sheet.scrollTop = 0;
    var hero = el('div', 'rw-vp-hero'), x = el('button', 'rw-vp-x', '✕'), head = el('div', 'rw-vp-head');
    hero.tabIndex = 0; hero.setAttribute('role', 'button'); hero.setAttribute('aria-label', t('enlarge'));
    x.type = 'button'; x.setAttribute('aria-label', t('close')); x.addEventListener('click', function (e) { e.stopPropagation(); close(); });
    var h2 = el('h2', '', v.n); h2.id = 'rwVpName';
    var tags = el('div', 'rw-vp-tags'); v.tags.forEach(function (k) { tags.append(el('span', '', t(k))); });
    head.append(el('small', '', [v.d, v.st || t(v.r)].filter(Boolean).join(' · ')), h2); if (v.hi) head.append(el('p', 'rw-vp-hi', v.hi)); head.append(tags);
    hero.append(el('div', 'rw-vp-stage'), el('div', 'rw-vp-shade'), el('span', 'rw-vp-count', '⤢'), head, x);
    hero.addEventListener('click', lightbox); hero.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); lightbox(); } });
    var body = el('div', 'rw-vp-body');
    body.append(el('p', 'rw-vp-credit'));
    var stats = el('div', 'rw-vp-stats');
    stats.append(stat('🏔', t('alt'),t('elev', { e: Number(v.e || 0).toLocaleString('en-IN') })));
    stats.append(stat('🗓', t('best'), plan.season.best));
    if (v.rail) stats.append(stat('🚆', t('rail'), v.rail[0] + ' · ~' + Math.round(v.rail[1]) + ' km'));
    if (v.cl) stats.append(stat('🌡', t('lo') + ' / ' + t('hi'), Math.min.apply(null, v.cl.tn) + '° / ' + Math.max.apply(null, v.cl.tx) + '°C'));
    else if (v.air) stats.append(stat('✈', t('airport'), v.air[0].replace(/ Airport$/, '') + ' · ~' + Math.round(v.air[1]) + ' km'));
    body.append(stats);
    var plansBody = plans(v), liveBox = el('section', 'rw-vp-livebox');
    body.append(liveBox);
    if (W.RWLive) W.RWLive.attach(liveBox, { la: v.la, lo: v.lo, name: v.n, district: v.d, state: v.st || '' }, function (d) { liveNotes(plansBody, d); });
    else liveBox.remove();
    var st = stays(v), hostCard = host(v);
    if (st) body.append(st); else body.append(hostCard);
    var tiles = el('div', 'rw-vp-tiles'), near = v.near || [];
    tiles.append(tile('🚆', t('reach'), plan.arrive[0], ul(plan.arrive)));
    var topBody = el('div');
    if (near.length) { var ol = el('ol', 'rw-vp-list'); near.forEach(function (n) { ol.append(el('li', '', n[1] + ' · ' + (A.lang() === 'hi' ? P.KIND_HI[n[0]] || n[0] : n[0]) + ' · ~' + Math.round(n[2]) + ' km')); }); topBody.append(ol); }
    else topBody.append(el('p', 'rw-vp-note', t('noattr')));
    tiles.append(tile('⛰️', t('top'), near.length ? near.slice(0, 2).map(function (n) { return n[1]; }).join(', ') : '', topBody));
    tiles.append(tile('🌦', t('climate'), plan.season.best, climate(v, plan)));
    if (g && g.culture.length) { var cu = el('div'); cu.append(ul(g.culture), el('p', 'rw-vp-note', t('culturesrc', { a: g.area }))); tiles.append(tile('🪔', t('culture'), g.culture[0], cu)); }
    if (g && g.permit) tiles.append(tile('📜', t('permits'), g.permit, el('p', '', g.permit)));
    if (g) { var co = el('div'); co.append(ul(g.cost), el('p', 'rw-vp-note', t('costsrc', { d: g.costChecked }))); tiles.append(tile('₹', t('cost'), g.cost[0], co)); }
    tiles.append(tile('🧭', t('plans'), P.purposes(v).map(function (p) { return t(p); }).join(' · '), plansBody));
    body.append(tiles);
    if (st) body.append(hostCard);
    body.append(el('p', 'rw-vp-note rw-vp-basis', t('basis')));
    var acts = el('div', 'rw-vp-actions'), go = el('button', 'rw-vp-go', t('plan')), tusk = el('button', 'rw-vp-ghost', t('tusk')), map = el('a', 'rw-vp-ghost', t('map'));
    go.type = tusk.type = 'button';
    go.addEventListener('click', function () { close(); A.plan(v); });
    tusk.setAttribute('data-rw-itinerary-place', v.n); tusk.setAttribute('data-rw-itinerary-days', String(Math.min(7, plan.days.length + 1))); tusk.addEventListener('click', close);
    map.href = A.mapLink(v); map.target = '_blank'; map.rel = 'noopener noreferrer';
    var guide = el('a', 'rw-vp-ghost', t('guide')); guide.href = '/villages/go.html?id=' + encodeURIComponent(v.id);  /* static village page (Village Corner) */
    acts.append(go, tusk, guide, map);
    sheet.append(hero, body, acts);
    show(0);
  }
  /* The tapped card grows into the popup's photo (FLIP); the rest of the sheet rises in after it. */
  function zoomFrom(card) {
    var hero = pop.querySelector('.rw-vp-hero'); if (!card || !hero || !motionOk() || !card.getBoundingClientRect) return;
    var r = card.getBoundingClientRect(), h = hero.getBoundingClientRect(); if (!r.width || !h.width) return;
    hero.style.transition = 'none'; hero.style.transformOrigin = '0 0';
    hero.style.transform = 'translate(' + (r.left - h.left) + 'px,' + (r.top - h.top) + 'px) scale(' + (r.width / h.width) + ',' + (r.height / h.height) + ')';
    void hero.offsetWidth;
    hero.style.transition = 'transform .55s cubic-bezier(.2,.8,.2,1)'; hero.style.transform = '';
  }
  function open(v, card) {
    if (!v || !A) return; ensure(); cur = v; lastFocus = D.activeElement;
    if (W.RWVillageTaste) W.RWVillageTaste.record('village', v);
    if (lb) lb.hidden = true;
    render(v);
    if (!isOpen()) { if (typeof W.rwOverlayOpen === 'function') W.rwOverlayOpen('rwVcPop', close); else { pop.classList.add('open'); D.body.style.overflow = 'hidden'; } }
    zoomFrom(card);
    var x = pop.querySelector('.rw-vp-x'); if (x && x.focus) x.focus({ preventScroll: true });
    W.clearInterval(timer);
    timer = W.setInterval(function () {
      if (!isOpen() || D.hidden || !motionOk() || (lb && !lb.hidden)) return;
      if (A.photosOf(cur).length > 1) show(idx + 1);
    }, 6000);
  }
  function close() {
    if (!pop) return; W.clearInterval(timer);
    if (typeof W.rwOverlayClose === 'function') W.rwOverlayClose('rwVcPop'); else { pop.classList.remove('open'); D.body.style.overflow = ''; }
    if (lastFocus && lastFocus.focus && lastFocus.isConnected) lastFocus.focus({ preventScroll: true });
  }
  W.RWVillagePopup = { open: open, close: close, isOpen: isOpen, get current() { return cur; } };
})(window);
