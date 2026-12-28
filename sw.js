/* RoamWise service worker
 * ---------------------------------------------------------------------------
 * Goal: never show an old page, old shop, old CSS or old JS after a deploy, and
 * still open fast and work offline. Strategy (Dec 2026, v178):
 *
 * 1) HTML, JS, CSS, JSON -> NETWORK-FIRST with a short wait. A conditional
 *    request (cache:'no-cache', If-None-Match) goes out every time, so an
 *    unchanged file is a tiny 304 and a changed one arrives at once. The
 *    cached copy answers only when offline or when the network takes longer
 *    than NET_WAIT_MS, so a slow link never freezes the page either.
 *    (Earlier versions were stale-while-revalidate with a 5-minute code
 *    window: the previous release was shown first and the new one only on
 *    the visit after, which is how an old shop appeared without a refresh.)
 *
 * 2) Install precaches the shell AND every same-origin script/stylesheet that
 *    index.html references, so even the second visit is fully cached.
 *
 * 3) Immutable media/assets (images, audio) -> CACHE FIRST, refreshed in the
 *    background.
 *
 * 4) Never cached: Firebase/Firestore, ads, geocoding/weather APIs, YouTube,
 *    and promo.mp4. Live data must stay live, and the video is tens of MB.
 * ------------------------------------------------------------------------- */

var VERSION = 'rw-v178-golden-brand';
var HTML_CACHE = VERSION + '-html';
var ASSET_CACHE = VERSION + '-assets';

/* Minimal precache: enough to boot offline. index.html + app.css + app.js are
   the three files the shell needs. index.html is fetched fresh when
   online, so we only seed it here as the offline fallback. */
var PRECACHE = [
  '/',
  '/index.html',
  '/lite/',
  '/app.css',
  '/mobile-stability.css',
  '/design/roamwise-akatsuki-theme.css',
  '/design/home-polish.css',
  '/design/celebrate.js',
  '/design/catalogue-core.js',
  '/design/catalogue-seed.js',
  '/design/design-engine.js',
  '/design/design-engine.css',
  '/design/stay-browser.css',
  '/js/ui/stay-browser.js',
  '/js/voice/stay-concierge.js',
  '/app.js',
  '/rw-config.js',
  '/js/runtime/freshness.js',
  '/js/boot/boot-ok.js',
  '/vendor/firebase/10.14.1/firebase-app-compat.js',
  '/vendor/firebase/10.14.1/firebase-auth-compat.js',
  '/vendor/firebase/10.14.1/firebase-firestore-compat.js',
  '/vendor/firebase/10.14.1/firebase-app-check-compat.js',
  '/vendor/qrcodejs/1.0.0/qrcode.min.js',
  '/js/audio/focus.js',
  '/js/audio/cues.js',
  '/js/core/user-preferences.js',
  '/js/itinerary/party-costs.js',
  '/platform-v5/audio-only.js',
  '/platform-v5/atlas-shinobi.js',
  '/assets/roamwise-opening-first.webp',
  '/destination-photos.js',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/apple-touch-icon.png',
  '/icons/favicon-32.png',
  '/assets/img/roamwise-logo-176.webp'
];

/* Every same-origin script/stylesheet the home page references, read from the
   live index.html, so the whole shell is cached after the first visit. */
function shellUrls() {
  return fetch('/index.html', { cache: 'no-cache' }).then(function (r) { return r.text(); }).then(function (html) {
    var out = [], re = /(?:src|href)="([^"#]+\.(?:js|css)(?:\?[^"]*)?)"/g, m;
    while ((m = re.exec(html))) {
      if (/^(?:[a-z]+:)?\/\//i.test(m[1]) || /^(?:data|blob):/i.test(m[1])) continue;
      var u = new URL(m[1], self.location.origin + '/');
      if (u.origin === self.location.origin && u.pathname.indexOf('/vendor/webllm/') !== 0) out.push(u.pathname + u.search);
    }
    return out;
  }).catch(function () { return []; });
}

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(HTML_CACHE).then(function (h) {
      /* Seed the HTML cache so the SECOND visit is already instant. */
      return Promise.all(['/', '/index.html'].map(function (u) { return h.add(u).catch(function () {}); }));
    }).then(function () { return caches.open(ASSET_CACHE); }).then(function (c) {
      /* addAll() rejects the whole install if ANY entry 404s. Add individually
         so one missing file can never brick the install. */
      return shellUrls().then(function (extra) {
        var all = PRECACHE.concat(extra.filter(function (u) { return PRECACHE.indexOf(u) === -1; }));
        return Promise.all(all.map(function (u) {
          return c.add(u).catch(function () { /* ignore a single miss */ });
        }));
      });
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        if (k.indexOf(VERSION) !== 0) return caches.delete(k); /* drop old versions */
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

/* Hosts whose responses must always come from the network. */
function isLive(url) {
  return /firestore|firebase|googleapis|googlesyndication|doubleclick|google-analytics|gstatic|open-meteo|frankfurter|youtube|ytimg|weserv|spotify|saavn/i.test(url);
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;                 /* never cache POST/PUT */

  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;  /* let cross-origin pass through */
  if (isLive(req.url)) return;
  if (/\.mp4$|\.webm$/i.test(url.pathname)) return; /* promo film: too big to cache */
  if (url.pathname.indexOf('/vendor/webllm/') === 0) return; /* 6 MB on-device AI engine: browser HTTP cache only */

  var isHTML = req.mode === 'navigate' ||
    (req.headers.get('accept') || '').indexOf('text/html') > -1;
  var isCode = /\.(?:css|js|mjs|json|webmanifest)$/i.test(url.pathname);

  if (isHTML || isCode) {
    var cacheName = isHTML ? HTML_CACHE : ASSET_CACHE;
    /* Network first for every page and every script/stylesheet. A cached copy is only used when the
       network is offline or slower than NET_WAIT_MS, so a visitor never sees an old shop, an old home
       page or old CSS/JS after a deploy (the earlier stale-while-revalidate and 5-minute code window
       served the previous release first and the new one only on the next visit).
       cache:'no-cache' sends If-None-Match, so unchanged files cost a 304, not a download. */
    var NET_WAIT_MS = isHTML ? 4000 : 3000;
    e.respondWith(
      caches.open(cacheName).then(function (c) {
        var cached = c.match(req).then(function (hit) {
          return hit || (isHTML ? c.match(url.pathname, { ignoreSearch: true }) : null);
        });
        var net = fetch(req, { cache: 'no-cache' }).then(function (res) {
          /* Never cache a redirected response: it cannot answer a navigation. */
          if (res && res.ok && !res.redirected) { c.put(req, res.clone()); }
          return res;
        });
        var raced = new Promise(function (resolve) {
          var settled = false;
          function done(v) { if (!settled) { settled = true; resolve(v); } }
          net.then(done, function () { done(null); });
          setTimeout(function () { cached.then(function (hit) { if (hit) done(hit); }); }, NET_WAIT_MS);
        });
        e.waitUntil(net.catch(function () {}));
        return raced.then(function (res) {
          if (res) return res;
          /* Network failed outright: cached copy, then the app shell for pages. */
          return cached.then(function (hit) {
            return hit || (isHTML ? caches.match('/index.html').then(function (shell) { return shell || Response.error(); }) : Response.error());
          });
        });
      })
    );
    return;
  }

  /* Immutable media/assets: cache first, then refresh in the background. */
  e.respondWith(
    caches.match(req).then(function (hit) {
      var net = fetch(req).then(function (res) {
        if (res && res.status === 200) {
          var copy = res.clone();
          caches.open(ASSET_CACHE).then(function (c) { c.put(req, copy); });
        }
        return res;
      }).catch(function () { return hit; });
      return hit || net;
    })
  );
});
