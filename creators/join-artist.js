/* Join page: renders the plans from artists-data.json. Joining itself happens in the self-onboarding hub (/onboard/?role=artist). */
(function () {
  'use strict';
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); };
  var planBox = document.getElementById('planBox'), planNote = document.getElementById('planNote');
  function card(p, k, hot) {
    return '<article class="plan' + (hot ? ' hot' : '') + '"><h3>' + esc(p.name) + '</h3><div class="pr">' + (p.price ? '&#8377;' + esc(p.price) + ' <small>one-time' + (p.days ? ' · ' + esc(p.days) + ' days' : '') + '</small>' : (k === 'thankyou' ? 'Optional <small>any amount, any time</small>' : 'Free')) + '</div><ul>' + (p.features || []).map(function (f) { return '<li>' + esc(f) + '</li>'; }).join('') + '</ul></article>';
  }
  function plans(d) {
    var P = d.plans || {}, o = d.launchOffer || {}, ob = document.getElementById('offerBox'), sl = document.getElementById('spotsLeft');
    if (ob && o.active) ob.textContent = o.text;
    var used = d.artists.filter(function (a) { return a.plan === 'founding'; }).length;
    if (sl && o.limit) sl.textContent = used + ' of ' + o.limit + ' founding spots taken. Natasha and Jagriti are invited artists with the same features.';
    planBox.innerHTML = ['founding', 'thankyou'].filter(function (k) { return P[k]; }).map(function (k) { return card(P[k], k, k === 'founding'); }).join('');
    var later = document.getElementById('planLater'); if (later) later.innerHTML = ['free', 'autopilot', 'spotlight', 'premium'].filter(function (k) { return P[k]; }).map(function (k) { return card(P[k], k, k === 'premium'); }).join('');
    planNote.textContent = 'Later prices are planned and may change. They are one-time, never auto-renewed, and the amount and any tax are shown before you pay.';
  }
  fetch('/creators/artists-data.json').then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(plans).catch(function () { planBox.innerHTML = '<p class="sa-note">Plans could not load. Free listing is always available: press Start above.</p>'; });

})();
