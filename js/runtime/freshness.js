// @ts-nocheck
/* Keep an installed PWA on the newest deployed code while retaining offline fallback. */
(function () {
  'use strict';

  var BUILD = 'rw-v178-golden-brand';
  var inApp = !!window.RW || (typeof window.PLAY_MODE !== 'undefined' && window.PLAY_MODE);
  if (inApp || !window.isSecureContext || !('serviceWorker' in navigator)) return;

  var refreshing = false;
  /* First visit: the new worker claims the page, which fires controllerchange.
     Reloading then would restart the page (and the opening film) a few seconds
     in for no benefit, since the page just loaded the newest code. Only reload
     when an EXISTING worker is replaced by an update. */
  var hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', function () {
    if (!hadController) { hadController = true; return; }
    if (refreshing) return;
    refreshing = true;
    try {
      if (sessionStorage.getItem('rw_sw_reload') === BUILD) return;
      sessionStorage.setItem('rw_sw_reload', BUILD);
    } catch (_) { /* best-effort, ignore */ }
    window.location.reload();
  });

  function update(registration) {
    if (!registration || typeof registration.update !== 'function') return;
    registration.update().catch(function () {});
  }

  /* Installing the worker re-reads the whole shell. Do it after the app has started (and a
     little later on slow links) so the first visit's bandwidth goes to getting the app up. */
  function afterBoot(fn) {
    var done = false, run = function () { if (done) return; done = true; fn(); };
    var slow = window.__RW_NET && window.__RW_NET.tier !== 'fast';
    var delay = slow ? 8000 : 1500;
    if (window.__RW_BOOTED) setTimeout(run, delay);
    else { window.addEventListener('rw:booted', function () { setTimeout(run, delay); }); setTimeout(run, 45000); }
  }
  afterBoot(function () {
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
    .then(function (registration) {
      update(registration);
      window.addEventListener('pageshow', function () { update(registration); });
      document.addEventListener('visibilitychange', function () {
        if (!document.hidden) update(registration);
      });
    })
    .catch(function () { /* Offline support is optional. */ });
  });
  /* Long-lived tabs and installed apps: tell the visitor when a newer deploy is live. build.json is written by
     tools/build-dist.cjs on every deploy; a changed stamp shows a small, dismissible "Refresh" bar. Never reloads by itself. */
  var seenBuild = null, noticeShown = false;
  function checkBuild() {
    if (noticeShown || !window.fetch) return;
    fetch('/build.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (!j || !j.build) return;
      if (seenBuild === null) { seenBuild = j.build; return; }
      if (j.build !== seenBuild) showNotice();
    }).catch(function () {});
  }
  function showNotice() {
    if (noticeShown || !document.body) return;
    noticeShown = true;
    var bar = document.createElement('div');
    bar.id = 'rwNewVersion';
    bar.setAttribute('role', 'status');
    bar.style.cssText = 'position:fixed;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom,0px));z-index:2147483000;max-width:420px;margin:0 auto;background:#0f1b2d;color:#fff;border-radius:12px;padding:10px 14px;display:flex;gap:10px;align-items:center;font:14px/1.3 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.3)';
    bar.innerHTML = '<span style="flex:1">A newer version of RoamWise is ready.</span><button type="button" id="rwNvGo" style="background:#f5b942;color:#111;border:0;border-radius:8px;padding:6px 12px;font:inherit;font-weight:600">Refresh</button><button type="button" id="rwNvX" aria-label="Dismiss" style="background:none;color:#fff;border:0;font-size:18px;padding:0 4px">\u00d7</button>';
    document.body.appendChild(bar);
    document.getElementById('rwNvGo').onclick = function () { window.location.reload(); };
    document.getElementById('rwNvX').onclick = function () { bar.remove(); };
  }
  afterBoot(function () {
    checkBuild();
    setInterval(checkBuild, 10 * 60 * 1000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) checkBuild(); });
  });
})();
