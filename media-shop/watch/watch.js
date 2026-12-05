/* /media-shop/watch/?film=<id> or ?song=<music id> — subscribers stream films and full-quality songs
 * (worker/handlers/screening.js). Others are offered a 48-hour rental (films) through the music store checkout. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var API = 'https://roamwise-api.founder-f53.workers.dev';
  var qs = new URLSearchParams(location.search), film = qs.get('film'), song = qs.get('song');
  var kind = film ? 'film' : 'song', id = String(film || song || '').slice(0, 40), info = null, auth = null;
  function say(t) { $('msg').textContent = t || ''; }
  if (!id) { $('gate').hidden = true; $('sub').textContent = 'Pick a film or song in the media shop.'; return; }
  $('rent').href = '/music/store/?watch=' + encodeURIComponent(id);

  if (kind === 'film') fetch(API + '/screen/catalogue').then(function (r) { return r.json(); }).then(function (c) {
    info = (c.films || []).find(function (f) { return f.id === id; });
    if (!info) return;
    $('title').textContent = info.title; $('sub').textContent = info.tagline + (info.language ? ' · ' + info.language : '');
    $('rent').textContent = 'Rent for ' + info.rentHours + ' hours · ₹' + Math.round(info.rentPaise / 100);
    if (!info.ready) { $('gateText').textContent = info.title + ' is coming soon. On release day you can rent it for ' + info.rentHours + ' hours, or watch it free with any RoamWise plan.'; $('signBtns').hidden = true; $('pwBox').hidden = true; $('buyBtns').hidden = false; $('rent').hidden = true; }
  }).catch(function () { /* the pass call still decides */ });
  else $('title').textContent = 'Full-quality stream';

  function play(url) {
    var p = $('player'); p.textContent = '';
    var m = document.createElement(kind === 'film' ? 'video' : 'audio');
    m.controls = true; m.autoplay = true; m.playsInline = true; m.setAttribute('controlsList', 'nodownload'); m.oncontextmenu = function () { return false; };
    if (kind === 'film' && info && info.poster) m.poster = info.poster;
    m.src = url; p.appendChild(m); $('gate').hidden = true;
  }
  function pass(user) {
    say('');
    user.getIdToken().then(function (t) {
      return fetch(API + '/screen/pass', { method: 'POST', headers: { authorization: 'Bearer ' + t, 'content-type': 'application/json' }, body: JSON.stringify({ kind: kind, id: id }) });
    }).then(function (r) { return r.json().then(function (j) { return { r: r, j: j }; }); }).then(function (x) {
      if (x.r.ok && x.j.url) return play(x.j.url);
      $('signBtns').hidden = true; $('pwBox').hidden = true;
      $('gateText').textContent = x.j.message || 'This is not available right now.';
      $('buyBtns').hidden = x.r.status !== 402; if (kind !== 'film') $('rent').hidden = true;
    }).catch(function () { say('Could not reach RoamWise. Check your connection.'); });
  }

  var cfg = window.RW_PARTNER_CONFIG && window.RW_PARTNER_CONFIG.firebase;
  try {
    if (!firebase.apps.length) firebase.initializeApp(cfg);
    auth = firebase.auth();
    auth.onAuthStateChanged(function (u) { if (u) pass(u); });
    $('google').onclick = function () { var p = new firebase.auth.GoogleAuthProvider(); auth.signInWithPopup(p).catch(function (e) { if (e && /popup/.test(e.code || '')) return auth.signInWithRedirect(p); say((e && e.message) || 'Sign-in did not complete.'); }); };
    $('pwForm').onsubmit = function (e) { e.preventDefault(); auth.signInWithEmailAndPassword($('pwEmail').value.trim(), $('pwPass').value).catch(function () { say('Sign-in failed. Check your email and password.'); }); };
  } catch (e) { say('Sign-in could not load.'); $('buyBtns').hidden = false; }
})();
