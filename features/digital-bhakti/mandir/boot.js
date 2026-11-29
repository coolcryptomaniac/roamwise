/* Tiny loader for the immersive mandir. The page ships only this file; the mandir's scripts
   (~28 KB gzip) load when the section nears the screen or on the first tap inside it, and the
   3-D engine (~180 KB gzip, self-hosted three.js) loads only on "Enter the mandir". */
(function (root) {
  'use strict';
  var doc = root.document, sec = doc.getElementById('mandir'); if (!sec) return;
  var here = doc.currentScript && doc.currentScript.src ? doc.currentScript.src : new URL('../features/digital-bhakti/mandir/boot.js', doc.baseURI).href;
  var base = new URL('./', here).href, files = ['strings', 'temples', 'director', 'physics', 'audio', 'voice', 'pooja', 'katha', '../sacred-offer', 'ui'], pending = null;
  function one(name) {
    return new Promise(function (resolve, reject) {
      var s = doc.createElement('script'); s.src = base + name + '.js'; s.async = false;
      s.onload = resolve; s.onerror = function () { reject(new Error('mandir: ' + name)); }; doc.head.appendChild(s);
    });
  }
  function load() {
    if (!pending) pending = files.reduce(function (p, f) { return p.then(function () { return one(f); }); }, Promise.resolve())
      .catch(function (e) { pending = null; sec.classList.add('mandir-offline'); throw e; });
    return pending;
  }
  root.RWMandirBoot = { load: load, files: files.slice() };
  // A tap that arrives before the scripts finish is replayed once they are ready.
  sec.addEventListener('click', function (e) {
    if (root.RWMandir && root.RWMandir.ui) return; var b = e.target.closest && e.target.closest('button'); if (!b) return;
    e.preventDefault(); e.stopPropagation(); load().then(function () { b.click(); }, function () { /* offline: buttons stay inert */ });
  }, true);
  if (root.location.hash === '#mandir' || typeof root.IntersectionObserver !== 'function') load().catch(function () {});
  else { var io = new root.IntersectionObserver(function (list) { if (list.some(function (x) { return x.isIntersecting; })) { io.disconnect(); load().catch(function () {}); } }, { rootMargin: '400px' }); io.observe(sec); }
})(window);
