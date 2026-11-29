/* RoamWise brand bar: logo + ROAMWISE (as on /blog and the homepage), "My RoamWise" and "Join".
   Skips pages that already show the RoamWise logo, pages embedded in the app (?embed=1) and iframes. */
(function () {
  'use strict';
  function run() {
    if (window.top !== window.self || /[?&]embed=1\b/.test(location.search) || document.querySelector('.rwb-bar,[data-rw-brand]')) return;
    if (document.querySelector('img[src*="roamwise-logo"],img[src*="icon-192"],img[src*="icon-512"]')) return;
    var bar = document.createElement('header');
    bar.className = 'rwb-bar'; bar.setAttribute('data-rw-brand', '');
    bar.innerHTML = '<div class="rwb-in"><a class="rwb-logo" href="/" aria-label="RoamWise home"><img src="/assets/img/roamwise-logo-176.webp" width="32" height="32" alt="">ROAMWISE</a>' +
      '<nav class="rwb-links" aria-label="RoamWise"><a href="/blog/">Planning notes</a><a href="/me/">My RoamWise</a><a class="rwb-pill" href="/onboard/">Join</a></nav></div>';
    document.body.insertBefore(bar, document.body.firstChild);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
})();
