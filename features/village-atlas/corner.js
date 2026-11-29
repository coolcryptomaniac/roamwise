/* Village Corner (home): an endless horizontal rail of Himalayan and North-East villages from the Village
   Atlas (itinerary-library/villages, mirrored to R2), Kumaon and Garhwal first, with a large animated
   feature panel for the selected village: photo (licensed, credited) or a clearly labelled illustration,
   computed facts, nearby places, and remote-work / wedding / trek itineraries from RWVillagePlan.
   Uses the shared RWRail engine. Additive: if anything fails, the home page is unchanged. */
(function (W) {
  'use strict';
  var D = W.document, REGIONS = ['kumaon', 'garhwal', 'himachal', 'northeast', 'ladakh'], PURPOSE = ['all', 'remote-work', 'wedding', 'trek', 'less-visited'];
  var state = { region: 'kumaon', purpose: 'all', q: '', sel: null, tab: null }, cache = {}, photos = null, manifest = null, rail = null, root = null;
  var T = {
    en: { kicker: 'VILLAGE CORNER · STAY · WORK · WED · TREK', title: '{n} Himalayan villages to discover', all: 'All', 'remote-work': 'Remote work', wedding: 'Weddings', trek: 'Trekking',
      'less-visited': 'Less-visited', search: 'Search a village or district', kumaon: 'Kumaon', garhwal: 'Garhwal', himachal: 'Himachal', northeast: 'North East', ladakh: 'Ladakh',
      plan: 'Plan with Ailon', tusk: 'Ask Ailon Tusk', host: 'Run a homestay here? List it free', map: 'Open map ↗', elev: '{e} m', best: 'Best time', avoid: 'Avoid', verify: 'Verify before you book',
      illus: 'Illustration — no licensed photo of this village yet.', photo: 'Photo', snow: 'Snow line', temple: 'Temple nearby', homestays: 'RoamWise homestays here', none: 'No villages match. Try another filter.',
      near: 'Nearby (mapped)', count: '{m} of {t} villages', d: 'Day {n}' },
    hi: { kicker: 'गाँव कोना · रहना · काम · विवाह · ट्रेक', title: 'खोजने के लिए {n} हिमालयी गाँव', all: 'सभी', 'remote-work': 'रिमोट वर्क', wedding: 'विवाह', trek: 'ट्रेकिंग',
      'less-visited': 'कम देखे गए', search: 'गाँव या ज़िला खोजें', kumaon: 'कुमाऊँ', garhwal: 'गढ़वाल', himachal: 'हिमाचल', northeast: 'पूर्वोत्तर', ladakh: 'लद्दाख',
      plan: 'Ailon से योजना', tusk: 'Ailon Tusk से पूछें', host: 'यहाँ होमस्टे चलाते हैं? निःशुल्क जोड़ें', map: 'नक्शा खोलें ↗', elev: '{e} मी', best: 'सबसे अच्छा समय', avoid: 'बचें', verify: 'बुकिंग से पहले जाँचें',
      illus: 'चित्रण — इस गाँव की लाइसेंस-युक्त फ़ोटो अभी नहीं है।', photo: 'फ़ोटो', snow: 'बर्फ़ीला क्षेत्र', temple: 'पास में मंदिर', homestays: 'यहाँ RoamWise होमस्टे', none: 'कोई गाँव नहीं मिला। दूसरा फ़िल्टर चुनें।',
      near: 'आसपास (नक्शे पर)', count: '{t} में से {m} गाँव', d: 'दिन {n}' }
  };
  function lang() { try { return (typeof W.rwLang === 'function' ? W.rwLang() : D.documentElement.lang || 'en').indexOf('hi') === 0 ? 'hi' : 'en'; } catch (e) { return 'en'; } }
  function t(k, v) { var s = (T[lang()][k] || T.en[k] || k); Object.keys(v || {}).forEach(function (x) { s = s.replace('{' + x + '}', v[x]); }); return s; }
  function el(tag, cls, text) { var e = D.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function base() {
    if (W.RW_ATLAS_BASE) return W.RW_ATLAS_BASE; var l = W.location;
    return /^https?:$/.test(l.protocol) && /(^|\.)roamwise\.(co\.in|tech)$|\.pages\.dev$|^127\.0\.0\.1$|^localhost$/.test(l.hostname) ? l.origin + '/itinerary-library/villages/' : 'https://roamwise.co.in/itinerary-library/villages/';
  }
  function getJSON(name) { return fetch(base() + name, { credentials: 'omit' }).then(function (r) { if (!r.ok) throw new Error(name + ' ' + r.status); return r.json(); }); }
  function region(key) {
    if (key === 'all') return Promise.all(REGIONS.map(region)).then(function (lists) { return [].concat.apply([], lists); });
    if (!cache[key]) cache[key] = getJSON(key + '.json').then(function (d) {
      if (d.schema !== 1 || !Array.isArray(d.villages)) throw new Error('atlas schema');
      return d.villages.slice().sort(function (a, b) { return (b.known ? 1 : 0) - (a.known ? 1 : 0) || b.s - a.s; });
    });
    return cache[key];
  }
  function photoOf(v) {
    var list = (photos && photos.photos && photos.photos[v.id]) || (v.photo ? [v.photo] : []);
    var p = list[0]; if (!p) return null;
    var src = p.r2 && W.RW_MEDIA_BASE ? W.RW_MEDIA_BASE.replace(/\/?$/, '/') + p.r2 : p.t || p.url;
    return /^https:\/\//.test(src || '') ? { src: src, credit: (p.a || p.credit || '') + ' · ' + (p.l || p.licence || ''), page: p.p || '' } : null;
  }
  /* A labelled illustration from the village's own numbers: ridges get higher with elevation, snow above 2,200 m. */
  function seed(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return function () { h = Math.imul(h ^ (h >>> 15), 2246822507); h ^= h >>> 13; return ((h >>> 0) % 1000) / 1000; }; }
  function scene(v, w, h) {
    var r = seed(v.id), sky = { northeast: ['#1d4d5f', '#f2c48d'], ladakh: ['#2a5fa8', '#e9d7b9'], himachal: ['#30558c', '#f3b98a'], garhwal: ['#27466e', '#f0a978'], kumaon: ['#3a3f78', '#f4b07b'] }[v.r] || ['#2b3a67', '#f2a37a'];
    var layers = '', cols = ['#2c3f5c', '#24344b', '#1b293a', '#132030'], snow = (v.e || 0) >= 2200;
    for (var L = 0; L < 4; L++) {
      var y0 = h * (0.42 + L * 0.13), amp = h * (0.18 - L * 0.03) * Math.min(1.4, (v.e || 1500) / 2000), d = 'M0 ' + h + ' L0 ' + y0.toFixed(1), x = 0;
      while (x < w) { x += w / (6 + L * 3) * (0.6 + r()); d += ' L' + x.toFixed(1) + ' ' + (y0 - amp * r()).toFixed(1); }
      d += ' L' + w + ' ' + h + ' Z'; layers += '<path class="L' + L + '" d="' + d + '" fill="' + cols[L] + '"/>';
      if (L === 0 && snow) layers += '<path d="' + d + '" fill="#fff" opacity=".55" clip-path="url(#c' + L + ')"/><clipPath id="c' + L + '"><rect width="' + w + '" height="' + (y0 - amp * 0.35).toFixed(1) + '"/></clipPath>';
    }
    var houses = ''; for (var i = 0; i < 5; i++) { var hx = w * (0.18 + r() * 0.64), hy = h * (0.8 + r() * 0.1); houses += '<rect x="' + hx.toFixed(1) + '" y="' + hy.toFixed(1) + '" width="' + (w * 0.025).toFixed(1) + '" height="' + (h * 0.03).toFixed(1) + '" fill="#e8c38a" opacity=".85"/>'; }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + sky[0] + '"/><stop offset="1" stop-color="' + sky[1] + '"/></linearGradient></defs><rect width="' + w + '" height="' + h + '" fill="url(#s)"/><circle cx="' + (w * (0.2 + r() * 0.6)).toFixed(1) + '" cy="' + (h * 0.22).toFixed(1) + '" r="' + (h * 0.06).toFixed(1) + '" fill="#fff3d0" opacity=".8"/>' + layers + houses + '</svg>';
  }
  function svgURI(v, w, h) { return 'url("data:image/svg+xml;charset=utf-8,' + encodeURIComponent(scene(v, w, h)) + '")'; }
  function tagLabel(x) { return t(x); }

  function card(v) {
    var b = el('button', 'rw-vc-card'); b.type = 'button'; b.dataset.id = v.id;
    var ph = photoOf(v); b.style.backgroundImage = ph ? 'linear-gradient(180deg,transparent 40%,#0b0910e6),url("' + ph.src + '")' : 'linear-gradient(180deg,transparent 40%,#0b0910e6),' + svgURI(v, 320, 220);
    b.setAttribute('aria-label', v.n + ', ' + (v.d || t(v.r)) + ', ' + v.e + ' m');
    var tags = el('span', 'rw-vc-tags'); v.tags.filter(function (x) { return x !== 'snow' && x !== 'temple'; }).sort(function (a, b) { return (b === state.purpose) - (a === state.purpose); }).slice(0, 2).forEach(function (x) { tags.append(el('i', '', tagLabel(x))); });
    b.append(tags, el('strong', '', v.n), el('small', '', (v.d || t(v.r)) + ' · ' + t('elev', { e: v.e })));
    if (state.sel && state.sel.id === v.id) b.classList.add('is-on');
    b.addEventListener('click', function () { select(v, true); });
    return b;
  }
  function select(v, user) {
    state.sel = v; state.tab = null; hero(v, user);
    root.querySelectorAll('.rw-vc-card').forEach(function (c) { c.classList.toggle('is-on', c.dataset.id === v.id); });
  }
  function hero(v, user) {
    var h = root.querySelector('.rw-vc-hero'), stage = h.querySelector('.rw-vc-stage'), ph = photoOf(v);
    var layer = el('div', 'rw-vc-layer'); // cross-fade: new layer animates in over the old one
    if (ph) { var img = el('img'); img.src = ph.src; img.alt = v.n; img.decoding = 'async'; img.onerror = function () { layer.innerHTML = scene(v, 1200, 700); }; layer.append(img); }
    else layer.innerHTML = scene(v, 1200, 700);
    stage.append(layer); W.setTimeout(function () { while (stage.children.length > 1) stage.removeChild(stage.firstElementChild); }, 900);
    var info = h.querySelector('.rw-vc-info'); info.textContent = '';
    info.append(el('small', 'rw-vc-where', [v.d, t(v.r), t('elev', { e: v.e })].filter(Boolean).join(' · ')), el('h3', '', v.n + (v.hi ? ' · ' + v.hi : '')));
    var tags = el('div', 'rw-vc-taglist'); v.tags.forEach(function (x) { tags.append(el('span', '', tagLabel(x))); }); info.append(tags);
    var credit = el('p', 'rw-vc-credit');
    if (ph) { credit.append(D.createTextNode(t('photo') + ': ')); var a = el('a', '', ph.credit); a.href = ph.page || ph.src; a.target = '_blank'; a.rel = 'noopener noreferrer'; credit.append(a); }
    else credit.textContent = t('illus');
    info.append(credit);
    var P = W.RWVillagePlan, purposes = P.purposes(v), pick = state.tab || purposes[0], tabs = el('div', 'rw-vc-tabs');
    purposes.forEach(function (p) { var b = el('button', p === pick ? 'is-on' : '', t(p)); b.type = 'button'; b.addEventListener('click', function () { state.tab = p; hero(v, false); }); tabs.append(b); });
    var plan = P.plan(v, pick, lang()), body = el('div', 'rw-vc-plan');
    body.append(el('h4', '', plan.title));
    var ol = el('ol'); plan.days.forEach(function (d) { var li = el('li'); li.append(el('b', '', t('d', { n: d.day }) + ' · ' + d.title + ' — ')); li.append(D.createTextNode(d.items.join(' · '))); ol.append(li); }); body.append(ol);
    var facts = el('ul', 'rw-vc-facts'); plan.arrive.forEach(function (x) { facts.append(el('li', '', x)); });
    facts.append(el('li', '', t('best') + ': ' + plan.season.best), el('li', '', t('avoid') + ': ' + plan.season.avoid)); body.append(facts);
    if (v.near && v.near.length) body.append(el('p', 'rw-vc-near', t('near') + ': ' + v.near.slice(0, 5).map(function (n) { return n[1] + ' (' + (lang() === 'hi' ? P.KIND_HI[n[0]] || n[0] : n[0]) + ', ~' + Math.round(n[2]) + ' km)'; }).join(' · ')));
    var ver = el('details', 'rw-vc-verify'); ver.append(el('summary', '', t('verify'))); var vl = el('ul'); plan.verify.forEach(function (x) { vl.append(el('li', '', x)); }); ver.append(vl); body.append(ver);
    if (v.homestays && v.homestays.length) { var hs = el('p', 'rw-vc-hs', t('homestays') + ': '); v.homestays.forEach(function (s, i) { hs.append(D.createTextNode((i ? ' · ' : '') + s.name)); }); body.append(hs); }
    body.append(el('p', 'rw-vc-basis', plan.basis));
    var acts = el('div', 'rw-vc-actions'), go = el('button', 'rw-vc-go', t('plan')); go.type = 'button';
    go.addEventListener('click', function () { var i = D.getElementById('destInput'); if (i) { i.value = v.n + ', ' + (v.d ? v.d + ', ' : '') + 'India'; i.dispatchEvent(new Event('input', { bubbles: true })); } if (typeof W.tabGo === 'function') W.tabGo('plan'); if (typeof W.runSearch === 'function') W.runSearch(); });
    var tusk = el('button', 'rw-vc-ghost', t('tusk')); tusk.type = 'button'; tusk.setAttribute('data-rw-itinerary-place', v.n); tusk.setAttribute('data-rw-itinerary-days', String(Math.min(7, plan.days.length + 1)));
    var host = el('a', 'rw-vc-ghost', t('host')); host.href = '/partner/?village=' + encodeURIComponent(v.id) + '&name=' + encodeURIComponent(v.n);
    var map = el('a', 'rw-vc-ghost', t('map')); map.href = 'https://www.openstreetmap.org/?mlat=' + v.la + '&mlon=' + v.lo + '#map=14/' + v.la + '/' + v.lo; map.target = '_blank'; map.rel = 'noopener noreferrer';
    acts.append(go, tusk, host, map);
    info.append(tabs, body, acts);
    h.querySelector('.rw-vc-live').textContent = v.n;
    if (user && h.getBoundingClientRect().top < 0 && h.scrollIntoView) h.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function byPurpose(v) { return state.purpose === 'all' || v.tags.indexOf(state.purpose) >= 0; }
  function match(v, q) {
    if (!q) return true; q = q.toLowerCase();
    return v.n.toLowerCase().indexOf(q) >= 0 || (v.d || '').toLowerCase().indexOf(q) >= 0 || (v.hi || '').indexOf(q) >= 0;
  }
  function reload() {
    return region(state.region).then(function (list) {
      var pool = list.filter(byPurpose), shown = pool.filter(function (v) { return match(v, state.q); });
      root.querySelector('.rw-vc-count').textContent = t('count', { m: shown.length, t: list.length });
      if (state.sel && !shown.some(function (v) { return v.id === state.sel.id; })) state.sel = null;
      root.querySelector('.rw-vc-empty').hidden = shown.length > 0;
      if (!rail) rail = W.RWRail.create(root.querySelector('.rw-vc-track'), { items: pool, render: card, match: match, pageSize: 14, loop: true });
      else rail.setItems(pool);
      rail.setQuery(state.q);
      if (shown.length && !state.sel) select(shown[0], false);
    });
  }
  function chips(list, key, cls) {
    var box = el('div', 'rw-vc-chips ' + cls); box.setAttribute('role', 'tablist');
    list.forEach(function (x) { var b = el('button', x === state[key] ? 'is-on' : '', t(x)); b.type = 'button'; b.dataset.v = x; b.setAttribute('aria-pressed', String(x === state[key]));
      b.addEventListener('click', function () { state[key] = x; box.querySelectorAll('button').forEach(function (c) { c.classList.toggle('is-on', c.dataset.v === x); c.setAttribute('aria-pressed', String(c.dataset.v === x)); }); reload(); }); box.append(b); });
    return box;
  }
  function build() {
    var sec = el('section', 'v v-home rw-vc'); sec.id = 'rwVillageCorner'; sec.setAttribute('aria-label', 'Village Corner');
    var head = el('div', 'rw-vc-head'); head.append(el('small', '', t('kicker')), el('h2', '', t('title', { n: (manifest.total || 0).toLocaleString('en-IN') })));
    var search = el('input', 'rw-vc-search'); search.type = 'search'; search.placeholder = t('search'); search.setAttribute('aria-label', t('search'));
    search.addEventListener('input', function () { state.q = search.value.trim().slice(0, 40); reload(); });
    var hero = el('div', 'rw-vc-hero'), stage = el('div', 'rw-vc-stage'), info = el('div', 'rw-vc-info'), live = el('p', 'rw-vc-live');
    live.setAttribute('aria-live', 'polite'); live.className = 'rw-vc-live rw-sr'; hero.append(stage, info, live);
    var track = el('div', 'rw-vc-track'); track.setAttribute('role', 'list');
    sec.append(head, chips(REGIONS.concat(['all']), 'region', 'rw-vc-regions'), chips(PURPOSE, 'purpose', 'rw-vc-purpose'), search, el('p', 'rw-vc-count'), hero, track, el('p', 'rw-vc-empty', t('none')));
    sec.querySelector('.rw-vc-empty').hidden = true;
    var src = el('p', 'rw-vc-src', 'Villages: GeoNames (CC BY 4.0) · photos: Wikimedia Commons, credited per photo · distances are straight-line.'); sec.append(src);
    return sec;
  }
  function mount() {
    if (D.getElementById('rwVillageCorner')) return true;
    var anchor = D.getElementById('rwDestRows') || D.getElementById('rwDestinationsRail') || D.getElementById('rwHomeCreators');
    if (!anchor || !W.RWRail || !W.RWVillagePlan) return false;
    root = build(); anchor.insertAdjacentElement('afterend', root);
    reload().catch(function () { root.remove(); });
    return true;
  }
  function start() {
    getJSON('manifest.json').then(function (m) {
      if (m.schema !== 1) return; manifest = m;
      if (m.photos) getJSON(m.photos).then(function (p) { photos = p; if (state.sel) hero(state.sel, false); }, function () { /* photos arrive after the first CI run */ });
      var tries = 0; (function again() { if (!mount() && tries++ < 40) W.setTimeout(again, 500); })();
    }).catch(function () { /* offline or not deployed yet: no corner */ });
  }
  W.RWVillageCorner = { start: start, scene: scene, match: match, get state() { return state; } };
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', start); else start();
})(window);
