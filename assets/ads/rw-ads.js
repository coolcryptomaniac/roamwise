/* Article ads (blog/ and guides/ only). Placement is decided at build time by
   tools/build-editorial.js: at most one in-article unit per ~800 words, only between
   sections, never above the fold, never beside a photo, a call to action or the sources.
   This file only fills those boxes:
   - nothing shows until the matching ID is set in /assets/ads/ad-slots.js
   - never inside the Android/iOS app (AdSense is for websites only)
   - never on Data Saver or 2G
   - each box is requested only when the reader scrolls near it
   - a box Google could not fill is hidden (CSS on data-ad-status="unfilled") */
(function () {
  'use strict';
  var slots = window.RW_AD_SLOTS || {};
  if (window.RW || (window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform())) return;
  var c = navigator.connection || {};
  if (c.saveData || /(^|-)2g$/.test(c.effectiveType || '')) return;
  function fill(ins) {
    if (ins.getAttribute('data-rw-done')) return;
    ins.setAttribute('data-rw-done', '1');
    try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { /* best-effort, ignore */ }
  }
  function start() {
    var boxes = document.querySelectorAll('ins.adsbygoogle.rw-ad[data-rw-slot]');
    var ready = [];
    for (var i = 0; i < boxes.length; i++) {
      var id = slots[boxes[i].getAttribute('data-rw-slot')];
      if (!id || !/^\d{6,}$/.test(String(id))) continue;
      boxes[i].setAttribute('data-ad-slot', String(id));
      boxes[i].style.display = 'block';
      ready.push(boxes[i]);
    }
    if (!ready.length) return;
    if (typeof IntersectionObserver === 'undefined') { ready.forEach(fill); return; }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) { io.unobserve(e.target); fill(e.target); } });
    }, { rootMargin: '800px 0px' });
    ready.forEach(function (b) { io.observe(b); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
