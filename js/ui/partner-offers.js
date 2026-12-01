// @ts-nocheck — classic DOM script (same as the other js/ui modules)
/* ============================================================================
   js/ui/partner-offers.js — partner (affiliate) offers, matched to context
   ============================================================================
   One small engine for third-party partner offers that RoamWise has really
   joined (data/partner-offers.json, status "live"). It never invents a link:
   an offer without a real https url from the programme's own dashboard is
   never shown.

   Where an offer can appear:
     - under an Ailon Tusk answer, only when the question itself is about what
       the offer does (RWPartnerOffers.tuskHTML, called from rich-reply.js);
     - inside a page that asks for one: <div data-rw-offer="creator"></div>;
     - as a slide in the homepage Spotlight banner (data/promos.json).
   Every link goes through /go/?o=<id>&p=<placement>, which counts the click
   and shows the disclosure before leaving RoamWise.

   Honest by design: every card carries a "Partner" badge and the disclosure
   line; the traveller can hide partner suggestions (30 days); nothing is
   shown on emergency, medical, payment or account questions; counts sent to
   the Worker are anonymous totals (offer, placement, view or click) with no
   user id and no query text. Rules and how to add a programme:
   AFFILIATE-ENGINE.md.
   ========================================================================= */
(function (root) {
  'use strict';
  var API = 'https://roamwise-api.founder-f53.workers.dev';
  var CATALOGUE = '/data/partner-offers.json';
  var HIDE_KEY = 'rw_partner_offers_hide', HIDE_DAYS = 30, TUSK_CAP = 2;
  var PLACEMENTS = { spotlight: 1, tusk: 1, inline: 1, email: 1, push: 1, social: 1, direct: 1 };
  var MAKE = /(?:^|[^\p{L}])(?:make|making|create|creating|edit|editing|turn|generate|generating|produce|shoot|shooting|film|filming|record|बना|बनाना|बनाओ|बनाएं)(?:$|[^\p{L}])/iu;
  var SENSITIVE = /\b(?:emergency|ambulance|police|sos|assault|suicide|self harm|medical|hospital|injury|accident|landslide|missing|scam|fraud|otp|password|refund|payment failed|complaint)\b|आपातकाल|इमरजेंसी|मदद चाहिए|अस्पताल/i;
  var state = { cat: null, off: {}, loading: null };

  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function norm(s) { return String(s == null ? '' : s).toLowerCase().replace(/\s+/g, ' ').trim(); }
  function has(text, word) {
    word = norm(word); if (!word) return false;
    var i = text.indexOf(word);
    while (i > -1) {
      var a = text.charAt(i - 1), b = text.charAt(i + word.length), edge = /[^\p{L}\p{N}]/u;
      if ((!a || edge.test(a)) && (!b || edge.test(b))) return true;
      i = text.indexOf(word, i + 1);
    }
    return false;
  }

  /* ---- pure helpers (also exported for tests) ---- */
  function isLive(o) { return !!o && o.status === 'live' && /^[a-z0-9-]{2,40}$/.test(String(o.id)) && /^https:\/\/[^\s"'<>]+$/.test(String(o.url || '')); }
  function liveOffers(cat) { return ((cat && cat.offers) || []).filter(isLive); }
  function safeQuery(q) { return !SENSITIVE.test(String(q || '')); }
  /* Score one offer against a question: 2 per strong keyword, 2 per weak keyword
     when the question also has a making verb, 1 when the page context fits. */
  function score(offer, text, ctx) {
    var t = norm(text), n = 0, making = MAKE.test(t);
    (offer.keywords || []).forEach(function (k) { if (has(t, k)) n += 2; });
    if (making) (offer.weak || []).forEach(function (k) { if (has(t, k)) n += 2; });
    if (ctx && (offer.contexts || []).indexOf(ctx) > -1) n += 1;
    return n;
  }
  function match(text, ctx, cat) {
    if (text && !safeQuery(text)) return [];
    return liveOffers(cat).map(function (o) { return { offer: o, score: score(o, text, ctx) }; })
      .filter(function (x) { return x.score > 0; })
      .sort(function (a, b) { return b.score - a.score; });
  }
  function goUrl(id, placement, campaign) {
    var p = PLACEMENTS[placement] ? placement : 'direct';
    var c = String(campaign || '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
    return '/go/?o=' + encodeURIComponent(id) + '&p=' + p + (c ? '&c=' + c : '');
  }

  /* ---- browser side ---- */
  function store(kind) { try { return root[kind]; } catch (_) { return null; } }
  function hidden() {
    try { var t = Number(store('localStorage').getItem(HIDE_KEY)) || 0; return t > 0 && Date.now() - t < HIDE_DAYS * 86400000; } catch (_) { return false; }
  }
  function hide() {
    try { store('localStorage').setItem(HIDE_KEY, String(Date.now())); } catch (_) { /* private mode */ }
    if (root.document) root.document.querySelectorAll('.rw-partner-offer').forEach(function (e) { e.remove(); });
  }
  function isOff(placement, id) { return !!(state.off[placement] || state.off['offer:' + id] || state.off.all); }
  function once(key) {
    try { var s = store('sessionStorage'), k = 'rw_aff_' + key, n = Number(s.getItem(k)) || 0; s.setItem(k, String(n + 1)); return n; } catch (_) { return 0; }
  }
  /* Anonymous total only: which offer, where, view or click. No user id, no question text. */
  function log(kind, id, placement, campaign) {
    try {
      var body = JSON.stringify({ o: id, p: PLACEMENTS[placement] ? placement : 'direct', k: kind === 'click' ? 'click' : 'view', c: campaign || '' });
      var nav = root.navigator;
      if (nav && nav.sendBeacon && nav.sendBeacon(API + '/aff/event', new Blob([body], { type: 'text/plain' }))) return true;
      if (root.fetch) root.fetch(API + '/aff/event', { method: 'POST', body: body, keepalive: true, credentials: 'omit', mode: 'cors' }).catch(function () { /* counting is best-effort */ });
      return true;
    } catch (_) { return false; }
  }
  function viewed(id, placement) { if (!once('v_' + id + '_' + placement)) log('view', id, placement); }

  function cardHTML(o, placement, compact) {
    var disclosure = (state.cat && state.cat.disclosure) || 'Partner link. RoamWise may earn a commission if you buy, at no extra cost to you.';
    var href = goUrl(o.id, placement);
    return '<section class="rw-partner-offer' + (compact ? ' tk-card' : '') + '" data-offer="' + esc(o.id) + '" aria-label="Partner suggestion" style="margin:' + (compact ? '12px 0 0' : '22px auto') + ';max-width:720px;border:1px solid #806da6;border-radius:16px;background:#1b1732;color:#f9f4ff;overflow:hidden;font-family:inherit">'
      + '<div style="display:flex;gap:14px;align-items:stretch;flex-wrap:wrap">'
      + (!compact && o.image ? '<img src="' + esc(o.image) + '" alt="" loading="lazy" decoding="async" width="240" height="135" style="flex:1 1 200px;max-width:280px;min-height:135px;object-fit:cover;display:block">' : '')
      + '<div style="flex:2 1 240px;padding:14px 16px;display:flex;flex-direction:column;gap:7px">'
      + '<span style="align-self:flex-start;font-size:10px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;border:1px solid #f5cd86;color:#f5cd86;border-radius:99px;padding:2px 8px">Partner</span>'
      + '<strong style="font-size:' + (compact ? '14' : '17') + 'px;line-height:1.25">' + esc(o.title || o.name) + '</strong>'
      + (o.text ? '<span style="font-size:12.5px;line-height:1.45;opacity:.9">' + esc(o.text) + '</span>' : '')
      + '<a href="' + esc(href) + '" target="_blank" rel="sponsored noopener" style="align-self:flex-start;background:#e6b86f;border-radius:9px;padding:9px 14px;color:#241128;font-weight:800;font-size:13px;text-decoration:none">' + esc(o.cta || ('Open ' + o.name)) + ' <span aria-hidden="true">→</span></a>'
      + '<span style="font-size:10.5px;color:#c9bcdc;line-height:1.4">' + esc(disclosure) + ' <button type="button" data-rw-partner-hide style="border:0;background:none;color:#c9bcdc;font-size:10.5px;text-decoration:underline;cursor:pointer;padding:0">Hide partner suggestions</button></span>'
      + '</div></div></section>';
  }

  /* Card under a Tusk answer. Returns '' unless the question is about what a live offer does. */
  function tuskHTML(q, intents) {
    try {
      if (!state.cat || hidden() || isOff('tusk')) return '';
      if (intents && (intents.smalltalk || intents._offers || intents._stayDesk)) return '';
      if (typeof root.rwTuskIsPublicQuery === 'function' && !root.rwTuskIsPublicQuery(q)) return '';
      var best = match(q, '', state.cat)[0];
      if (!best || best.score < 2 || isOff('tusk', best.offer.id)) return '';
      if (once('t_' + best.offer.id) >= TUSK_CAP) return '';
      viewed(best.offer.id, 'tusk');
      return cardHTML(best.offer, 'tusk', true);
    } catch (_) { return ''; }
  }

  /* Fill every <div data-rw-offer="context" [data-placement="inline"]> on the page. */
  function mount(scope) {
    var doc = root.document; if (!doc || !state.cat) return 0;
    var n = 0;
    (scope || doc).querySelectorAll('[data-rw-offer]:not([data-rw-offer-done])').forEach(function (el) {
      el.setAttribute('data-rw-offer-done', '1');
      var ctx = el.getAttribute('data-rw-offer') || '', placement = el.getAttribute('data-placement') || 'inline';
      var offer = liveOffers(state.cat).filter(function (o) { return (o.contexts || []).indexOf(ctx) > -1; })[0];
      if (!offer || hidden() || isOff(placement, offer.id)) { el.hidden = true; return; }
      el.innerHTML = cardHTML(offer, placement, false); n++;
      if (root.IntersectionObserver) {
        var io = new root.IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { viewed(offer.id, placement); io.disconnect(); } }); }, { threshold: 0.5 });
        io.observe(el);
      } else viewed(offer.id, placement);
    });
    return n;
  }

  function getJson(u, ms) {
    var ctrl = root.AbortController ? new root.AbortController() : null;
    var t = setTimeout(function () { if (ctrl) ctrl.abort(); }, ms || 4000);
    return root.fetch(u, ctrl ? { signal: ctrl.signal, credentials: 'omit' } : { credentials: 'omit' }).then(function (r) { clearTimeout(t); if (!r.ok) throw 0; return r.json(); });
  }
  function load() {
    if (state.loading) return state.loading;
    /* Remote switch (admin, /admin/affiliates/): placements or offers turned off without a release.
       If it cannot be read, contextual cards stay on (they only answer a matching question). */
    var cfg = getJson(API + '/aff/config', 2500).then(function (d) { (d && Array.isArray(d.off) ? d.off : []).forEach(function (k) { state.off[String(k)] = 1; }); }).catch(function () { /* default: nothing off */ });
    state.loading = Promise.all([getJson(CATALOGUE, 6000), cfg]).then(function (r) { state.cat = r[0]; return state.cat; }).catch(function () { state.cat = null; return null; });
    return state.loading;
  }

  var api = { load: load, match: function (text, ctx, cat) { return match(text, ctx, cat || state.cat); }, liveOffers: liveOffers, isLive: isLive, safeQuery: safeQuery, score: score, goUrl: goUrl, tuskHTML: tuskHTML, mount: mount, log: log, hide: hide, cardHTML: cardHTML, _state: state };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  root.RWPartnerOffers = api;
  if (!root.document) return;
  root.document.addEventListener('click', function (e) { var b = e.target && e.target.closest && e.target.closest('[data-rw-partner-hide]'); if (b) { e.preventDefault(); hide(); } });
  var start = function () { load().then(function () { mount(); }); };
  if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', start); else start();
})(typeof window !== 'undefined' ? window : globalThis);
