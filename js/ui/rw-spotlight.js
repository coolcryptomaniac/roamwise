// @ts-nocheck — classic DOM script, typed checks add noise here (same as other js/ui modules)
/* ============================================================================
   js/ui/rw-spotlight.js — Spotlight: RoamWise's in-house promotion banner
   ============================================================================
   The rectangular carousel at the top of the homepage: offers, joining, shop,
   info, events and promotions. Content is configurable without code:
     1. Worker GET /promos (edge-cached 5 min; reads Firestore config/promos,
        edited at /admin/promos/) — one Firestore read per cache window,
        whatever the traffic, so cost stays near zero at any scale;
     2. falls back to the static /data/promos.json if the Worker is slow or down.
   Per slide: schedule (start/end, IST dates), priority + weight, audience
   (views, countries, signed-in or not), badge, theme, image, CTA.
   UX: autoplay with pause on hover/focus/hidden tab, swipe, arrows, dots,
   keyboard, reduced-motion respect, Ken Burns image drift, shimmer CTA.
   Every link gets utm_source=spotlight&utm_content=<id> for measurement.
   ========================================================================= */
(function () {
  'use strict';
  /* 30 Nov 2026: two banners from one config. slot 'top' (default) above the hero, slot 'foot' above the footer.
     Paid "Featured" partners (Worker /featured + /featured/featured.json) join the top banner as slides instead of
     taking their own strip on the page; with none live, the pinned "Be featured here" slide invites partners. */
  var HOSTS = [['top', document.getElementById('rwSpotlight')], ['foot', document.getElementById('rwSpotlightFoot')]].filter(function (h) { return h[1]; });
  if (!HOSTS.length) return;
  var API = 'https://roamwise-api.founder-f53.workers.dev/promos';
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var THEMES = { gold: 1, teal: 1, violet: 1, rose: 1, night: 1 };

  function istToday() { return new Date(Date.now() + 19800000).toISOString().slice(0, 10); }
  function userCountry() { var m = /-([A-Z]{2})$/.exec((navigator.language || '').toUpperCase()); return m ? m[1] : ''; }
  function signedIn() { try { return !!(window.firebase && firebase.apps && firebase.apps.length && firebase.auth().currentUser); } catch (_) { return false; } }
  function view() { return (document.body && document.body.dataset.view) || 'home'; }

  /* Pure selection — exported for tests via window.RWSpotlight.pick. */
  function pick(items, ctx) {
    var today = ctx.today, out = [];
    (items || []).forEach(function (p) {
      if (!p || !p.title || !p.href) return;
      if (p.start && today < p.start) return;
      if (p.end && today > p.end) return;
      var a = p.audience || {};
      if (a.views && a.views.length && a.views.indexOf(ctx.view) < 0) return;
      if (a.countries && a.countries.length && ctx.country && a.countries.indexOf(ctx.country) < 0) return;
      if (a.signedIn === true && !ctx.signedIn) return;
      if (a.signedIn === false && ctx.signedIn) return;
      out.push(p);
    });
    /* priority first; inside one priority, a weighted shuffle so equal slides share the first position fairly */
    return out.map(function (p) { return { p: p, k: (p.priority || 0) * 1000 + Math.pow(Math.random(), 1 / Math.max(1, Math.min(10, p.weight || 1))) * 999 }; })
      .sort(function (x, y) { return y.k - x.k; }).map(function (x) { return x.p; }).slice(0, 12);
  }
  function tag(href, id) {
    if (!/^\/(?!\/)|^https:\/\/roamwise\.co\.in\//.test(href)) return href;
    var hashAt = href.indexOf('#');
    var path = hashAt < 0 ? href : href.slice(0, hashAt);
    var hash = hashAt < 0 ? '' : href.slice(hashAt);
    var separator = path.indexOf('?') < 0 ? '?' : /[?&]$/.test(path) ? '' : '&';
    return path + separator + 'utm_source=spotlight&utm_medium=banner&utm_content=' + encodeURIComponent(id || 'slide') + hash;
  }

  function render(host, slides, interval) {
    if (!slides.length) { host.hidden = true; return; }
    host.hidden = false;
    host.innerHTML =
      '<div class="rws-track" aria-live="off">' + slides.map(function (p, i) {
        var theme = THEMES[p.theme] ? p.theme : 'gold';
        return '<a class="rws-slide rws-' + theme + (i === 0 ? ' is-on' : '') + '" href="' + esc(tag(p.href, p.id)) + '" role="group" aria-roledescription="slide" aria-label="' + (i + 1) + ' of ' + slides.length + ': ' + esc(p.title) + '" data-id="' + esc(p.id) + '"' + (i === 0 ? '' : ' tabindex="-1" aria-hidden="true"') + '>' +
          (p.image ? '<span class="rws-img"><img src="' + esc(p.image) + '" alt="" loading="' + (i === 0 ? 'eager' : 'lazy') + '" decoding="async"' + (i === 0 ? ' fetchpriority="high"' : '') + '></span>' : '') +
          '<span class="rws-shade"></span><span class="rws-copy">' + (p.badge ? '<span class="rws-badge">' + esc(p.badge) + '</span>' : '') +
          '<b class="rws-title">' + esc(p.title) + '</b>' + (p.text ? '<span class="rws-text">' + esc(p.text) + '</span>' : '') +
          '<span class="rws-cta">' + esc(p.cta || 'Open') + ' <i aria-hidden="true">→</i></span></span></a>';
      }).join('') + '</div>' +
      (slides.length > 1 ? '<button type="button" class="rws-nav rws-prev" aria-label="Previous">‹</button><button type="button" class="rws-nav rws-next" aria-label="Next">›</button>' +
        '<div class="rws-dots" role="tablist" aria-label="Choose slide">' + slides.map(function (p, i) { return '<button type="button" role="tab" aria-label="' + esc(p.title) + '"' + (i === 0 ? ' aria-selected="true"' : '') + ' data-i="' + i + '"><span></span></button>'; }).join('') + '</div>' +
        '<button type="button" class="rws-pause" aria-label="Pause slides">❚❚</button>' : '');
    host.style.setProperty('--rws-interval', interval + 's');
    if (slides.length < 2) return;

    var els = host.querySelectorAll('.rws-slide'), dots = host.querySelectorAll('.rws-dots button'), cur = 0, timer = null, paused = false, hold = false;
    function go(n) {
      els[cur].classList.remove('is-on'); els[cur].setAttribute('aria-hidden', 'true'); els[cur].tabIndex = -1; dots[cur].removeAttribute('aria-selected');
      cur = (n + els.length) % els.length;
      els[cur].classList.add('is-on'); els[cur].removeAttribute('aria-hidden'); els[cur].removeAttribute('tabindex'); dots[cur].setAttribute('aria-selected', 'true');
      host.classList.remove('rws-tick'); void host.offsetWidth; if (!paused && !reduce) host.classList.add('rws-tick');
    }
    function start() { stop(); if (paused || hold || reduce || document.hidden) return; host.classList.add('rws-tick'); timer = setInterval(function () { go(cur + 1); }, interval * 1000); }
    function stop() { if (timer) clearInterval(timer); timer = null; host.classList.remove('rws-tick'); }
    host.querySelector('.rws-prev').addEventListener('click', function () { go(cur - 1); start(); });
    host.querySelector('.rws-next').addEventListener('click', function () { go(cur + 1); start(); });
    dots.forEach(function (d) { d.onclick = function () { go(+d.getAttribute('data-i')); start(); }; });
    var pb = host.querySelector('.rws-pause');
    pb.addEventListener('click', function () { paused = !paused; pb.textContent = paused ? '▶' : '❚❚'; pb.setAttribute('aria-label', paused ? 'Play slides' : 'Pause slides'); paused ? stop() : start(); });
    host.addEventListener('mouseenter', function () { hold = true; stop(); });
    host.addEventListener('mouseleave', function () { hold = false; start(); });
    host.addEventListener('focusin', function () { hold = true; stop(); });
    host.addEventListener('focusout', function () { hold = false; start(); });
    host.addEventListener('keydown', function (e) { if (e.key === 'ArrowRight') { go(cur + 1); e.preventDefault(); } if (e.key === 'ArrowLeft') { go(cur - 1); e.preventDefault(); } });
    document.addEventListener('visibilitychange', function () { document.hidden ? stop() : start(); });
    var x0 = null, moved = false;
    host.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; moved = false; hold = true; stop(); }, { passive: true });
    host.addEventListener('touchmove', function (e) { if (x0 != null && Math.abs(e.touches[0].clientX - x0) > 12) moved = true; }, { passive: true });
    host.addEventListener('touchend', function (e) { if (x0 != null && moved) { var dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 40) go(cur + (dx < 0 ? 1 : -1)); } x0 = null; hold = false; start(); });
    host.addEventListener('click', function (e) { if (moved && /** @type {Element} */ (e.target).closest('.rws-slide')) { e.preventDefault(); moved = false; } }, true);
    start();
  }

  function getJson(u, ms) {
    var ctrl = window.AbortController ? new AbortController() : null;
    var t = setTimeout(function () { if (ctrl) ctrl.abort(); }, ms || 1800);
    return fetch(u, ctrl ? { signal: ctrl.signal, cache: 'no-cache' } : {}).then(function (r) { clearTimeout(t); if (!r.ok) throw 0; return r.json(); });
  }
  function load() {
    var stat = getJson('/data/promos.json', 4000).catch(function () { return { items: [] }; });
    return getJson(API).then(function (d) { if (!d || !d.items || !d.items.length) throw 0; return d; })
      .then(function (live) { /* pinned defaults (e.g. the foot banner, "Be featured") stay even when the admin list is live */
        return stat.then(function (st) { var ids = {}; live.items.forEach(function (p) { ids[p.id] = 1; }); return { interval: live.interval, items: live.items.concat((st.items || []).filter(function (p) { return p && p.pinned && !ids[p.id]; })) }; });
      }).catch(function () { return stat; });
  }
  /* Paid Featured slots -> top-banner slides (theme night). Same sources the old Featured strip used. */
  function featured() {
    var today = istToday();
    var get = function (u) { return getJson(u, 2500).catch(function () { return { items: [] }; }); };
    return Promise.all([get('https://roamwise-api.founder-f53.workers.dev/featured'), get('/featured/featured.json')]).then(function (d) {
      var seen = {}, out = [];
      [].concat((d[0] && d[0].items) || [], (d[1] && d[1].items) || []).forEach(function (i) {
        var k = i && (i.id || i.name); if (!k || seen[k] || !i.href || (i.until && i.until < today)) return; seen[k] = 1;
        if (!/^https:\/\/|^\/(?!\/)/.test(String(i.href))) return;
        out.push({ id: 'featured-' + String(k).toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 30), kind: 'promo', title: String(i.name).slice(0, 90),
          text: ([i.kind, i.town].filter(Boolean).join(' · ') + (i.blurb ? ' · ' + i.blurb : '')).slice(0, 180), cta: 'Have a look', href: i.href,
          image: i.image && /^\/(?!\/)/.test(i.image) ? i.image : '', badge: 'Featured', theme: 'night', priority: 75 + Math.min(20, (i.tier || 0) * 5), weight: 5 });
      });
      return out.slice(0, 6);
    });
  }

  /** @type {any} */ (window).RWSpotlight = { pick: pick, tag: tag };
  Promise.all([load(), featured().catch(function () { return []; })]).then(function (r) {
    var d = r[0] || { items: [] }, ctx = { today: istToday(), country: userCountry(), signedIn: signedIn(), view: view() };
    var all = (d.items || []).concat(r[1]);
    if (r[1].length) all = all.filter(function (p) { return p.id !== 'be-featured'; }); /* real partners replace the invitation */
    HOSTS.forEach(function (h) {
      render(h[1], pick(all.filter(function (p) { return (p.slot === 'foot' ? 'foot' : 'top') === h[0]; }), ctx), Math.max(3, Math.min(15, +d.interval || 6)));
    });
  }).catch(function () { HOSTS.forEach(function (h) { h[1].hidden = true; }); });
})();
