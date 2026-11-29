/* features/live/near-me.js (RWNearMe) — the "Suggestions near me" switch in Push notifications settings.

   On: turns on Travel ideas, asks for location once, and sends only a COARSE point (rounded to 0.1 degree,
   about 10 km) to the RoamWise Worker (POST /push/near). After that it refreshes silently at most every
   6 hours, only while the app is open, only if location permission is already granted, and only if the
   person has moved. Off: the Worker deletes the saved point. Nothing runs in the background.
   What arrives: one pick near them (a village, its plan, a partner stay; offers only if Offers is on);
   how many a week depends on the plan (pricing.html#near-you). */
(function (W) {
  'use strict';
  var D = W.document, KEY = 'rw_near_v1', API = (W.RW_API_BASE || 'https://roamwise-api.founder-f53.workers.dev').replace(/\/+$/, '');
  var REFRESH_MS = 6 * 3600e3;
  function read() { try { return JSON.parse(W.localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; } }
  function write(v) { try { W.localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* private mode */ } }
  function coarse(n) { return Math.round(Number(n) * 10) / 10; }
  function currentUser() { try { return W.firebase && W.firebase.auth && W.firebase.auth().currentUser; } catch (e) { return null; } }
  function toast(m) { try { W.showToast(m); } catch (e) { /* no toast here */ } }
  function geo() { var c = W.Capacitor; return c && c.isNativePlatform && c.isNativePlatform() && c.Plugins && c.Plugins.Geolocation; }

  function granted() {
    var G = geo();
    if (G && G.checkPermissions) return G.checkPermissions().then(function (p) { return p.location === 'granted' || p.coarseLocation === 'granted'; }).catch(function () { return false; });
    if (W.navigator.permissions && W.navigator.permissions.query) return W.navigator.permissions.query({ name: 'geolocation' }).then(function (p) { return p.state === 'granted'; }).catch(function () { return false; });
    return Promise.resolve(false);
  }
  function locate() {
    var G = geo();
    if (G) return G.getCurrentPosition({ enableHighAccuracy: false, timeout: 15000, maximumAge: 1800000 }).then(function (p) { return p.coords; });
    return new Promise(function (ok, no) {
      if (!W.navigator.geolocation) return no(new Error('no_geo'));
      W.navigator.geolocation.getCurrentPosition(function (p) { ok(p.coords); }, no, { enableHighAccuracy: false, timeout: 15000, maximumAge: 1800000 });
    });
  }
  function post(body) {
    var u = currentUser(); if (!u) return Promise.reject(new Error('signin'));
    return u.getIdToken().then(function (t) {
      return W.fetch(API + '/push/near', { method: 'POST', headers: { authorization: 'Bearer ' + t, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    }).then(function (r) { return r.json().catch(function () { return {}; }); });
  }
  function send(c) {
    var la = coarse(c.latitude), lo = coarse(c.longitude), s = read();
    if (s.la === la && s.lo === lo && Date.now() - (s.at || 0) < REFRESH_MS) return Promise.resolve({ ok: true, unchanged: true });
    return post({ la: la, lo: lo }).then(function (r) { if (r && r.ok) write({ on: true, la: la, lo: lo, at: Date.now() }); return r; });
  }

  function enable(box) {
    if (!currentUser()) { toast('Sign in to get picks near you.'); return Promise.resolve(false); }
    try { if (typeof W.rwPushSetCategory === 'function') W.rwPushSetCategory('travel', true); } catch (e) { /* settings still save below */ }
    return locate().then(send).then(function (r) {
      if (r && r.ok) { toast('Done. Picks near you will arrive by notification.'); return true; }
      toast((r && r.message) || 'Could not save that right now. Please try again.'); return false;
    }).catch(function () { toast('Location is needed for picks near you. You can allow it in your phone settings.'); return false; });
  }
  function disable() { write({ on: false }); return post({ off: true }).catch(function () { return null; }); }

  /* Quiet refresh while the app is open: never prompts, never runs without the switch on. */
  function refresh() {
    var s = read(); if (!s.on || Date.now() - (s.at || 0) < REFRESH_MS || !currentUser()) return Promise.resolve(null);
    return granted().then(function (ok) { return ok ? locate().then(send) : null; }).catch(function () { return null; });
  }

  function mount(box) {
    if (!box || box.querySelector && box.querySelector('#rwNearToggle')) return;
    var row = D.createElement('label');
    row.setAttribute('style', 'display:flex;gap:10px;align-items:flex-start;margin-top:12px;padding:12px;border:1px solid var(--gold,#c9a24a);border-radius:12px;background:var(--bg3);cursor:pointer');
    row.innerHTML = '<input id="rwNearToggle" type="checkbox" style="margin-top:3px;width:18px;height:18px;accent-color:var(--gold)">'
      + '<span><b style="display:block;font-size:12.5px">Suggestions near me</b>'
      + '<small style="display:block;color:var(--t2);line-height:1.55;margin-top:3px">Villages, ready itineraries and RoamWise stays close to where you are, plus offers if you allow them. Uses your area (about 10 km), never your exact spot. Free: 1 a week; members get more, with live drive times. <a href="/pricing.html#near-you">See plans</a></small></span>';
    box.appendChild(row);
    var cb = row.querySelector('input');
    cb.checked = !!read().on;
    cb.addEventListener('change', function () {
      if (cb.checked) enable().then(function (ok) { if (!ok) cb.checked = false; });
      else disable();
    });
  }

  W.RWNearMe = { mount: mount, enable: enable, disable: disable, refresh: refresh, _coarse: coarse };
  function later() { W.setTimeout(refresh, 8000); }
  if (D.readyState === 'complete') later(); else W.addEventListener('load', later);
  D.addEventListener('visibilitychange', function () { if (D.visibilityState === 'visible') refresh(); });
})(window);
