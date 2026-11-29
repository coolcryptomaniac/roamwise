// @ts-nocheck
/* Digital Bhakti offers on sacred trips. When a planner result, an Ailon Tusk itinerary or a Tusk
   answer is about a famous Hindu temple destination (Kedarnath, Kashi, Tirupati…), a small card offers
   the matching RoamWise Digital Bhakti session with its live price and the temple's OFFICIAL site for
   real puja. Additive only: it never changes the plan, never blocks rendering, and fails silently.
   Data: itinerary-library/data/sacred-temples.json (mirrored to R2). Logic: features/digital-bhakti/sacred-offer.js. */
(function (W) {
  'use strict';
  var D = W.document, S = W.RWSacredOffer, MARK = 'data-rw-bhakti', shown = {}, timer = 0;
  if (!S || !D) return;
  if (typeof W.PLAY_MODE !== 'undefined' && W.PLAY_MODE) return; // Play builds: no outside digital purchases (Play billing policy)
  function lang() { try { return (typeof W.rwLang === 'function' ? W.rwLang() : D.documentElement.lang || 'en').indexOf('hi') === 0 ? 'hi' : 'en'; } catch (e) { return 'en'; } }
  function dismissed(id) { try { return W.sessionStorage.getItem('rw_bhakti_hide_' + id) === '1'; } catch (e) { return false; } }
  function hide(id) { try { W.sessionStorage.setItem('rw_bhakti_hide_' + id, '1'); } catch (e) { /* private mode */ } }
  function make(tag, cls, text) { var e = D.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  function card(t) {
    var o = S.offer(t, lang()), box = make('aside', 'rw-bhakti-offer'), hi = lang() === 'hi';
    box.setAttribute('aria-label', o.title); box.dataset.temple = t.id;
    var head = make('div', 'rw-bhakti-head'); head.append(make('span', 'rw-bhakti-om', '🪔'), make('strong', '', o.title));
    var x = make('button', 'rw-bhakti-x', '×'); x.type = 'button'; x.setAttribute('aria-label', hi ? 'यह सुझाव छिपाएँ' : 'Hide this suggestion');
    x.addEventListener('click', function () { hide(t.id); box.remove(); }); head.append(x);
    var go = make('a', 'rw-bhakti-go', hi ? 'डिजिटल भक्ति खोलें ↗' : 'Open Digital Bhakti ↗'); go.href = o.href;
    var row = make('div', 'rw-bhakti-row'); row.append(make('span', 'rw-bhakti-price', o.price), go);
    box.append(head, make('p', '', o.body), row);
    var small = make('p', 'rw-bhakti-note', o.disclaimer + ' ');
    if (o.official) { var a = make('a', '', o.official.name + ' ↗'); a.href = o.official.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; small.append(a); }
    else small.append(D.createTextNode(hi ? 'मंदिर की अपनी आधिकारिक वेबसाइट देखें।' : 'Check the temple’s own official website.'));
    box.append(small);
    return box;
  }
  function attach(el, placeText, intentText, chat) {
    if (!el || el.hasAttribute(MARK)) return; el.setAttribute(MARK, '1');
    var temples = S.match(placeText, { intent: S.INTENT.test(intentText || '') });
    temples.forEach(function (t) {
      if (dismissed(t.id) || (chat && shown[t.id])) return; // in chat, offer each temple once per session
      if (chat) shown[t.id] = true; el.appendChild(card(t));
    });
  }
  function scan() {
    timer = 0;
    // 1) Planner result cards: match on the destination name only, intent from the whole card.
    D.querySelectorAll('#results .card').forEach(function (c) {
      var name = c.querySelector('.card-name'), ctry = c.querySelector('.card-ctry');
      if (name) attach(c, name.textContent + ' ' + (ctry ? ctry.textContent : ''), c.textContent.slice(0, 2000), false);
    });
    // 2) Ailon Tusk itinerary cards: destination + stop names.
    D.querySelectorAll('.rw-tusk-itinerary').forEach(function (c) {
      var stops = ''; try { stops = JSON.parse(c.getAttribute('data-rw-map-stops') || '[]').map(function (s) { return s.name || s; }).join(' '); } catch (e) { /* plain card */ }
      attach(c, (c.getAttribute('data-rw-map-name') || '') + ' ' + stops + ' ' + (c.getAttribute('aria-label') || ''), c.textContent.slice(0, 2000), true);
    });
    // 3) Plain Tusk answers: the traveller's question + Tusk's reply (e.g. "Delhi to Kedarnath in May").
    D.querySelectorAll('#heroLog [data-who="tusk"], #cpLog [data-who="tusk"]').forEach(function (b) {
      if (b.querySelector('.rw-tusk-itinerary')) { b.setAttribute(MARK, '1'); return; }
      var q = b.previousElementSibling, asked = q && q.getAttribute('data-who') === 'me' ? q.textContent : '';
      attach(b, asked + ' ' + b.textContent.slice(0, 1500), asked + ' ' + b.textContent.slice(0, 1500), true);
    });
  }
  function later() { if (!timer) timer = W.setTimeout(function () { S.load().then(scan, function () { /* offline: no offer */ }); }, 350); }
  function watch() {
    ['results', 'heroLog', 'cpLog'].forEach(function (id) { var el = D.getElementById(id); if (el && W.MutationObserver) new W.MutationObserver(later).observe(el, { childList: true, subtree: true }); });
    later();
  }
  W.RWBhaktiOffer = { scan: function () { return S.load().then(scan); }, card: card };
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', watch); else watch();
})(window);
