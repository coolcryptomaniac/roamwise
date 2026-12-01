/* features/i18n/auto-translate.js (RWI18n) — RoamWise in 23 languages, without hand-tagging every string.

   English stays the source in the HTML and in every script. In another language this module walks the page
   (text, placeholders, titles, aria-labels), swaps each English string for its translation from
   /i18n/dict (one cached file per language) and keeps watching new content (MutationObserver), so cards,
   pop-ups and sheets that appear later are translated too. Strings with no translation yet are reported
   (/i18n/miss, batched, capped); the Worker translates the most-wanted ones every hour with Workers AI, so
   the app gets more complete by itself. Switching back to English restores the originals exactly.
   Not translated: inputs the user types, chat messages (Tusk already answers in the chosen language),
   code, prices/numbers-only text, and anything marked translate="no" / .notranslate / data-no-i18n.

   Language picker: the existing menus (RW_LANGS in js/ui/settings-modal.js) get the full list; rwSetLang()
   now also translates the page. First visit: a small prompt suggests the visitor's language (Kumaon ->
   Kumaoni, Garhwal -> Garhwali, Punjab -> Punjabi, Kerala -> Malayalam, France -> French ...). */
(function (W) {
  'use strict';
  var D = W.document, API = (W.RW_API_BASE || 'https://roamwise-api.founder-f53.workers.dev').replace(/\/+$/, '');
  var LS_LANG = 'rw_lang', LS_DICT = 'rw_i18n_dict_', LS_ASKED = 'rw_i18n_asked', DICT_TTL = 6 * 3600e3;
  var LANGS = [
    ['en', 'English', 'English'], ['hi', 'हिन्दी', 'Hindi'], ['kfy', 'कुमाऊँनी', 'Kumaoni (beta)'], ['gbm', 'गढ़वळि', 'Garhwali (beta)'],
    ['pa', 'ਪੰਜਾਬੀ', 'Punjabi'], ['bn', 'বাংলা', 'Bengali'], ['mr', 'मराठी', 'Marathi'], ['gu', 'ગુજરાતી', 'Gujarati'], ['ta', 'தமிழ்', 'Tamil'],
    ['te', 'తెలుగు', 'Telugu'], ['kn', 'ಕನ್ನಡ', 'Kannada'], ['ml', 'മലയാളം', 'Malayalam'], ['or', 'ଓଡ଼ିଆ', 'Odia'], ['ne', 'नेपाली', 'Nepali'],
    ['fr', 'Français', 'French'], ['de', 'Deutsch', 'German'], ['es', 'Español', 'Spanish'], ['it', 'Italiano', 'Italian'], ['pt', 'Português', 'Portuguese'],
    ['ru', 'Русский', 'Russian'], ['ja', '日本語', 'Japanese'], ['ko', '한국어', 'Korean'], ['zh', '中文', 'Chinese']
  ];
  var CODES = LANGS.map(function (l) { return l[0]; });
  var SKIP = /^(SCRIPT|STYLE|NOSCRIPT|CODE|PRE|TEXTAREA|INPUT|SELECT|OPTION|SVG|CANVAS|IFRAME|KBD|SAMP)$/;
  var ATTRS = ['placeholder', 'title', 'aria-label'];
  var FALLBACK = { kfy: 'hi', gbm: 'hi' };   /* Kumaoni/Garhwali show Hindi until their own text exists */
  var lang = 'en', dict = {}, fb = {}, orig = new WeakMap(), origAttr = new WeakMap(), missing = {}, sent = 0, timer = 0, observer = null, busy = false;

  function norm(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }
  /* Same key as worker/lib/i18n-core.js keyOf(): FNV-1a 32-bit hex + '-' + length. */
  function keyOf(s) {
    var t = norm(s), h = 0x811c9dc5;
    for (var i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return ('0000000' + h.toString(16)).slice(-8) + '-' + t.length;
  }
  function translatable(t) {
    if (t.length < 2 || t.length > 300 || !/[A-Za-z]{2}/.test(t)) return false;
    if (/^(https?:\/\/|www\.)\S+$/i.test(t) || /^[\w.+-]+@[\w-]+\.[\w.]+$/.test(t)) return false;
    return true;
  }
  function lsGet(k) { try { return W.localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { W.localStorage.setItem(k, v); } catch (e) { /* private mode */ } }
  function skipEl(el, attrsOnly) {
    for (var n = el; n && n.nodeType === 1; n = n.parentNode) {
      if (!(attrsOnly && n === el && /^(INPUT|TEXTAREA|SELECT)$/.test(n.nodeName)) && (SKIP.test(n.nodeName) || n.isContentEditable)) return true;
      if (n.getAttribute && (n.getAttribute('translate') === 'no' || n.hasAttribute('data-no-i18n') || n.hasAttribute('data-who'))) return true;
      if (n.classList && (n.classList.contains('notranslate') || n.classList.contains('msg') || n.classList.contains('chat-msg') || n.classList.contains('tusk-msg'))) return true;
    }
    return false;
  }
  function look(t) { var k = keyOf(t), v = dict[k]; if (v) return v; if (FALLBACK[lang] && fb[k] && !missing[t]) want(t); return fb[k] || ''; }
  function want(src) {
    if (lang === 'en' || missing[src] || sent > 600) return;
    missing[src] = 1;
    if (!timer) timer = W.setTimeout(flush, 4000);
  }
  function flush() {
    timer = 0;
    var items = Object.keys(missing).filter(function (s) { return missing[s] === 1; }).slice(0, 40);
    if (!items.length || lang === 'en') return;
    items.forEach(function (s) { missing[s] = 2; }); sent += items.length;
    W.fetch(API + '/i18n/miss', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ lang: lang, items: items }), keepalive: true }).catch(function () { /* next visit */ });
    var f = FALLBACK[lang], fbItems = f ? items.filter(function (s) { return !fb[keyOf(s)]; }) : [];
    if (fbItems.length) W.fetch(API + '/i18n/miss', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ lang: f, items: fbItems }), keepalive: true }).catch(function () { /* next visit */ });
    if (Object.keys(missing).some(function (s) { return missing[s] === 1; })) timer = W.setTimeout(flush, 10000);
  }

  function doText(node) {
    var cur = node.nodeValue;
    var base = orig.has(node) ? orig.get(node) : cur;
    if (lang === 'en') { if (orig.has(node) && cur !== base) node.nodeValue = base; return; }
    var t = norm(base); if (!translatable(t)) return;
    var tr = look(t);
    if (!tr) { want(t); return; }
    if (!orig.has(node)) orig.set(node, base);
    var lead = base.match(/^\s*/)[0], tail = base.match(/\s*$/)[0], next = lead + tr + tail;
    if (cur !== next) node.nodeValue = next;
  }
  function doAttrs(el) {
    var saved = origAttr.get(el);
    ATTRS.forEach(function (a) {
      if (!el.hasAttribute(a)) return;
      var cur = el.getAttribute(a), base = saved && saved[a] != null ? saved[a] : cur;
      if (lang === 'en') { if (saved && saved[a] != null && cur !== base) el.setAttribute(a, base); return; }
      var t = norm(base); if (!translatable(t)) return;
      var tr = look(t);
      if (!tr) { want(t); return; }
      if (!saved) { saved = {}; origAttr.set(el, saved); }
      if (saved[a] == null) saved[a] = base;
      if (cur !== tr) el.setAttribute(a, tr);
    });
  }
  function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) { if (root.parentNode && !skipEl(root.parentNode)) doText(root); return; }
    if (root.nodeType !== 1) return;
    if (skipEl(root)) { if (!skipEl(root, true)) doAttrs(root); return; }
    doAttrs(root);
    var tw = D.createTreeWalker(root, 5 /* element + text */, null), n;
    while ((n = tw.nextNode())) {
      if (n.nodeType === 1) { if (!skipEl(n, true)) doAttrs(n); }
      else if (n.nodeValue && /\S/.test(n.nodeValue) && n.parentNode && !skipEl(n.parentNode)) doText(n);
    }
  }
  function applyAll() {
    busy = true;
    try { walk(D.body); D.title && (function () { /* titles stay English for search engines */ })(); } finally { busy = false; }
  }
  function watch() {
    if (observer || !W.MutationObserver) return;
    observer = new MutationObserver(function (list) {
      if (busy) return;
      busy = true;
      try {
        list.forEach(function (m) {
          if (m.type === 'childList') m.addedNodes.forEach(walk);
          else if (m.type === 'characterData') { if (!orig.has(m.target) || norm(m.target.nodeValue) !== norm(look(norm(orig.get(m.target))) || '')) { orig.delete(m.target); walk(m.target); } }
          else if (m.type === 'attributes') walk(m.target);
        });
      } finally { busy = false; }
    });
    observer.observe(D.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }

  function loadDict(code) {
    if (code === 'en') return Promise.resolve({});
    var c = null; try { c = JSON.parse(lsGet(LS_DICT + code) || 'null'); } catch (e) { c = null; }
    var fresh = c && Date.now() - c.at < DICT_TTL;
    var net = W.fetch(API + '/i18n/dict?lang=' + encodeURIComponent(code)).then(function (r) { return r.json(); }).then(function (j) {
      var s = (j && j.strings) || {};
      lsSet(LS_DICT + code, JSON.stringify({ at: Date.now(), strings: s }));
      return s;
    }).catch(function () { return (c && c.strings) || {}; });
    return fresh ? Promise.resolve(c.strings) : net;
  }
  function set(code) {
    if (CODES.indexOf(code) < 0) code = 'en';
    /* A page with its own reviewed text (RWLocalLang, e.g. partner/join/lang.js) handles the languages it
       covers; machine translation stays off there so the two never fight over the same text. */
    var local = W.RWLocalLang;
    if (local && code !== 'en' && local.handles(code)) {
      lsSet(LS_LANG, code);
      if (lang !== 'en') { lang = 'en'; dict = {}; fb = {}; applyAll(); }
      local.apply(code);
      return Promise.resolve();
    }
    if (local) local.apply('en');
    lang = code; lsSet(LS_LANG, code);
    try { D.documentElement.setAttribute('lang', code === 'kfy' || code === 'gbm' ? 'hi' : code); } catch (e) { /* best effort */ }
    /* Voice and Tusk replies follow the language where the phone has a speech locale for it. */
    try { var vp = D.getElementById('rwHomeVoiceLang'), loc = (code === 'kfy' || code === 'gbm' ? 'hi' : code) + '-IN';
      if (vp && [].some.call(vp.options, function (o) { return o.value === loc; })) vp.value = loc; else if (vp && code === 'en') vp.value = 'en-IN'; } catch (e) { /* optional */ }
    if (code === 'en') { dict = {}; fb = {}; applyAll(); return Promise.resolve(); }
    return Promise.all([loadDict(code), FALLBACK[code] ? loadDict(FALLBACK[code]) : Promise.resolve({})]).then(function (r) {
      if (lang !== code) return; dict = r[0] || {}; fb = r[1] || {}; applyAll(); watch();
    });
  }

  /* Give the existing pickers the full list, and make rwSetLang() translate the page too. */
  function hookPickers() {
    try {
      if (Array.isArray(W.RW_LANGS)) {
        LANGS.forEach(function (l) { if (!W.RW_LANGS.some(function (x) { return x.code === l[0]; })) W.RW_LANGS.push({ code: l[0], label: l[2], native: l[1] }); });
        var m = D.getElementById('langMenu'); if (m) { m.style.maxHeight = '60vh'; m.style.overflowY = 'auto'; }
        if (typeof W.rwInitLang === 'function' && m) m.innerHTML = W.RW_LANGS.map(function (L) { return '<button class="lang-opt notranslate" onclick="rwSetLang(\'' + L.code + '\');rwToggleLangMenu()">' + L.native + '<small>' + L.label + '</small></button>'; }).join('');
      }
      var sel = D.querySelectorAll('select[data-rw-lang-select], #settingsLang');
      sel.forEach(function (s) { s.classList.add('notranslate'); LANGS.forEach(function (l) { if (![].some.call(s.options, function (o) { return o.value === l[0]; })) { var o = D.createElement('option'); o.value = l[0]; o.textContent = l[1] + ' · ' + l[2]; s.appendChild(o); } }); });
      var prev = W.rwSetLang;
      if (typeof prev === 'function' && !prev._rwI18n) {
        var wrapped = function (code) { try { prev(code); } catch (e) { /* old system is a bonus */ } set(code); };
        wrapped._rwI18n = true; W.rwSetLang = wrapped;
      } else if (typeof prev !== 'function') { W.rwSetLang = function (code) { set(code); }; W.rwSetLang._rwI18n = true; }
    } catch (e) { /* never break the page */ }
  }

  /* First visit: suggest the visitor's own language once. */
  function suggest() {
    if (lsGet(LS_LANG) || lsGet(LS_ASKED)) return;
    W.fetch(API + '/i18n/langs').then(function (r) { return r.json(); }).then(function (j) {
      var s = ((j && j.suggest) || []).filter(function (c) { return c !== 'en' && CODES.indexOf(c) >= 0; })[0];
      if (!s) return;
      lsSet(LS_ASKED, '1');
      var L = LANGS.filter(function (l) { return l[0] === s; })[0];
      var bar = D.createElement('div');
      bar.className = 'notranslate'; bar.setAttribute('role', 'dialog');
      bar.style.cssText = 'position:fixed;left:50%;bottom:calc(16px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:2147482000;width:min(440px,calc(100vw - 20px));display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:12px 14px;border-radius:16px;background:rgba(24,20,36,.96);color:#f6f1e7;box-shadow:0 14px 36px rgba(0,0,0,.45);font-family:Outfit,system-ui,sans-serif;font-size:14px';
      bar.innerHTML = '<span style="flex:1;min-width:180px">🌐 RoamWise in <b>' + L[1] + '</b>?</span>'
        + '<button data-l="' + s + '" style="border:0;border-radius:10px;padding:8px 14px;background:#f5c542;color:#1a1022;font-weight:700">' + L[1] + '</button>'
        + (s !== 'hi' ? '<button data-l="hi" style="border:1px solid rgba(255,255,255,.2);border-radius:10px;padding:8px 12px;background:transparent;color:#f6f1e7">हिन्दी</button>' : '')
        + '<button data-l="en" style="border:0;background:transparent;color:#b9b2c6;padding:8px">English</button>';
      bar.addEventListener('click', function (e) {
        var b = e.target.closest && e.target.closest('[data-l]'); if (!b) return;
        bar.remove(); if (typeof W.rwSetLang === 'function') W.rwSetLang(b.getAttribute('data-l')); else set(b.getAttribute('data-l'));
      });
      D.body.appendChild(bar);
      W.setTimeout(function () { if (bar.parentNode) bar.remove(); }, 20000);
    }).catch(function () { /* no suggestion */ });
  }

  W.RWI18n = { set: set, lang: function () { return lang; }, langs: LANGS, keyOf: keyOf, _walk: walk };
  function start() {
    hookPickers();
    var saved = lsGet(LS_LANG);
    if (saved && saved !== 'en') set(saved);
    W.setTimeout(suggest, 2500);
  }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', start); else start();
})(window);
