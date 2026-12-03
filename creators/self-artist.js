/* Page of an artist who joined through self-onboarding: /creators/self-artist.html?s=<slug>.
   Data comes from the Worker (GET /onboard/artist), which returns a page only while the artist is live. */
(function () {
  'use strict';
  var API = 'https://roamwise-api.founder-f53.workers.dev', root = document.getElementById('artistRoot');
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); };
  var safeImg = function (u) { return typeof u === 'string' && u.indexOf(API + '/media/p/') === 0 ? u : ''; };
  var slug = (new URLSearchParams(location.search).get('s') || '').toLowerCase().replace(/[^a-z0-9-]/g, '');
  function work(w, a) {
    var img = safeImg(w.image);
    return '<article class="art-work">' + (img ? '<img src="' + esc(img) + '" alt="' + esc(w.title) + ' by ' + esc(a.name) + '" loading="lazy">' : '') +
      '<h3>' + esc(w.title) + '</h3><p class="art-small">' + [w.medium, w.size].filter(Boolean).map(esc).join(' · ') + '</p><p><b>' + esc(w.price) + '</b></p></article>';
  }
  function enquire(a) {
    if (a.whatsapp) return '<a class="art-button" rel="noopener" href="https://wa.me/' + esc(a.whatsapp) + '?text=' + encodeURIComponent('Hello ' + a.name + ', I found your work on RoamWise and would like to enquire.') + '">Enquire on WhatsApp</a>';
    if (a.portfolio) return '<a class="art-button" rel="noopener nofollow" href="' + esc(a.portfolio) + '">See portfolio and enquire</a>';
    return '';
  }
  function render(a) {
    document.title = a.name + ', ' + a.studio + ' | RoamWise artist';
    var m = document.querySelector('meta[name=description]'); if (m) m.setAttribute('content', (a.bio || a.name + ' is an independent artist on RoamWise.').slice(0, 155));
    root.innerHTML = '<header class="art-hero"><div><span class="art-eyebrow">FOUNDING ARTIST</span><h1>' + esc(a.name) + '<span>' + esc(a.studio) + (a.town || a.state ? ' · ' + esc([a.town, a.state].filter(Boolean).join(', ')) : '') + '</span></h1>' +
      (a.bio ? '<p class="art-lead">' + esc(a.bio) + '</p>' : '') + '<p class="art-actions">' + enquire(a) + '</p></div></header>' +
      '<section class="art-section"><span class="art-eyebrow">WORK</span><h2>Original work</h2><div class="art-works">' + a.artworks.map(function (w) { return work(w, a); }).join('') + '</div></section>' +
      '<section class="art-section"><p class="art-small">' + [a.themes.length ? 'Art forms: ' + a.themes.map(esc).join(', ') : '', a.commissions ? 'Custom commissions: ' + esc(a.commissions) : '', a.shipping ? 'Shipping: ' + esc(a.shipping) : '', a.workshops && a.workshops !== 'No' ? 'Workshops: ' + esc(a.workshops) : ''].filter(Boolean).join(' · ') +
      '</p><p class="art-small">You buy directly from the artist. RoamWise does not hold the payment or guarantee authenticity, delivery or refunds. Read the <a href="artist-terms.html">Artist terms</a>.</p></section>';
  }
  if (!slug) { root.innerHTML = '<section class="art-section"><h1>Artist not found</h1><p><a href="/creators/gallery.html">See all artists</a></p></section>'; return; }
  fetch(API + '/onboard/artist?s=' + encodeURIComponent(slug)).then(function (r) { if (!r.ok) throw r.status; return r.json(); }).then(function (d) { render(d.artist); })
    .catch(function () { root.innerHTML = '<section class="art-section"><h1>Artist page not available</h1><p>This page is not live right now. <a href="/creators/gallery.html">See all artists</a>.</p></section>'; });
})();
