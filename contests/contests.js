/* /contests/ — monthly contests (worker/handlers/contests.js). Read is public; entering and voting need sign-in. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var API = 'https://roamwise-api.founder-f53.workers.dev';
  var auth = null, user = null, data = null;
  var NAMES = { 'referral-race': 'Referral race', 'best-itinerary': 'Best itinerary', 'village-story': 'Village story', 'creator-reel': 'Creator reel' };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function coins(n) { return '₹' + Number(n).toLocaleString('en-IN'); }
  function safeLink(u) { try { var x = new URL(u); return x.protocol === 'https:' ? x.href : '#'; } catch (e) { return '#'; } }
  function call(path, body) {
    if (!user) return Promise.reject(new Error('Sign in first.'));
    return user.getIdToken().then(function (t) {
      return fetch(API + path, { method: 'POST', headers: { authorization: 'Bearer ' + t, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.message || 'Something went wrong. Try again.'); return j; }); });
  }

  function render() {
    var d = data;
    if (!d.enabled) { $('list').innerHTML = '<section class="card"><h2>Contests open soon</h2><p class="muted">Check back shortly.</p></section>'; return; }
    try { $('ends').textContent = 'This month’s contests close on ' + new Date(d.endsAt).toLocaleString('en-IN', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }) + ' (India time).'; } catch (e) { /* optional */ }
    var pool = d.pool ? '<section class="card pool"><span class="eyebrow">Prize pool this month</span><h2>' + coins(d.pool.soFar) + ' <small>of up to ' + coins(d.pool.full) + '</small></h2>'
      + '<div class="bar"><span style="width:' + Math.min(100, Math.round(d.pool.soFar / (d.pool.full || 1) * 100)) + '%"></span></div>'
      + '<p class="muted">The pool grows with every stay booked on RoamWise this month (' + d.pool.sharePct + '% of what RoamWise earns from them). If it ends below the full amount, every prize shrinks by the same share.</p></section>' : '';
    $('list').innerHTML = pool + d.contests.map(function (c) {
      var prizes = '<ol class="prizes">' + c.prizes.map(function (p, i) { return '<li><b>' + ['1st', '2nd', '3rd'][i] + '</b> up to ' + coins(p) + ' credit</li>'; }).join('') + '</ol>';
      var body;
      if (c.kind === 'referral') {
        body = '<p class="muted">No form to fill: friends count by themselves when they finish a paid stay booked with your link.</p>'
          + '<a class="btn" href="/wallet/#invite">Get my referral link</a>'
          + '<h3>Leaderboard</h3><ol class="board">' + ((c.leaders || []).length ? c.leaders.map(function (l) { return '<li><span>' + esc(l.name) + '</span><b>' + l.score + ' friend' + (l.score === 1 ? '' : 's') + '</b></li>'; }).join('') : '<li class="muted">No finished referrals yet this month. Be first.</li>') + '</ol>';
      } else {
        body = '<details class="enter"><summary class="btn">Enter this contest</summary><form data-enter="' + c.id + '" class="row">'
          + '<input name="title" maxlength="80" required placeholder="Title of your entry">'
          + '<input name="link" type="url" inputmode="url" required placeholder="' + esc(c.linkHint || 'Link') + '">'
          + '<textarea name="caption" maxlength="300" rows="2" placeholder="A line about it (optional)"></textarea>'
          + '<button class="btn" type="submit">Submit entry</button><p class="msg" role="status"></p></form></details>'
          + '<h3>Entries · vote for your favourites</h3><ul class="entries">' + ((c.entries || []).length ? c.entries.map(function (e) {
            return '<li><div><a href="' + esc(safeLink(e.link)) + '" target="_blank" rel="noopener nofollow ugc"><b>' + esc(e.title) + '</b></a><small>' + esc(e.name) + (e.caption ? ' · ' + esc(e.caption) : '') + '</small></div>'
              + '<button class="vote" data-vote="' + esc(e.id) + '" data-c="' + c.id + '" type="button" aria-label="Vote for ' + esc(e.title) + '">▲ <span>' + e.votes + '</span></button></li>';
          }).join('') : '<li class="muted">No entries yet. Yours could be first.</li>') + '</ul>';
      }
      return '<section class="card contest" id="' + c.id + '"><span class="eyebrow">' + esc(c.short) + '</span><h2>' + esc(c.title) + '</h2><p>' + esc(c.how) + '</p>' + prizes + body + '</section>';
    }).join('');
    document.querySelectorAll('form[data-enter]').forEach(function (f) {
      f.onsubmit = function (ev) {
        ev.preventDefault();
        var m = f.querySelector('.msg'); m.className = 'msg'; m.textContent = user ? 'Sending…' : 'Sign in first (top of the page).';
        if (!user) return;
        call('/contests/enter', { contest: f.dataset.enter, title: f.elements.title.value, link: f.elements.link.value, caption: f.elements.caption.value }).then(function (j) { m.textContent = j.message; f.reset(); load(); })
          .catch(function (e) { m.className = 'msg bad'; m.textContent = e.message; });
      };
    });
    document.querySelectorAll('[data-vote]').forEach(function (b) {
      b.onclick = function () {
        if (!user) { $('meMsg').textContent = 'Sign in to vote.'; $('me').scrollIntoView({ behavior: 'smooth' }); return; }
        b.disabled = true;
        call('/contests/vote', { contest: b.dataset.c, entry: b.dataset.vote }).then(function (j) {
          var n = b.querySelector('span'); n.textContent = Number(n.textContent) + 1; b.classList.add('done');
          $('meMsg').className = 'msg'; $('meMsg').textContent = 'Vote counted. ' + j.votesLeft + ' vote' + (j.votesLeft === 1 ? '' : 's') + ' left in this contest.';
        }).catch(function (e) { b.disabled = false; $('meMsg').className = 'msg bad'; $('meMsg').textContent = e.message; });
      };
    });
    var w = d.winners;
    if (w && w.winners && w.winners.length) {
      $('winList').innerHTML = w.winners.map(function (x) { return '<li><span>' + esc(NAMES[x.contest] || x.contest) + ' · #' + x.rank + '</span><b>' + esc(x.name) + (x.title ? ' — ' + esc(x.title) : '') + '</b><small>' + coins(x.coins) + ' credit</small></li>'; }).join('');
      $('winners').hidden = false;
    }
    // Older Spotlight links appended tracking after the fragment.
    var target = location.hash.slice(1).split('?')[0];
    if (/^[\w-]+$/.test(target) && Object.prototype.hasOwnProperty.call(NAMES, target)) {
      var card = $(target);
      if (card) card.scrollIntoView();
    }
  }
  function load() {
    return fetch(API + '/contests').then(function (r) { return r.json(); }).then(function (j) { data = j; render(); })
      .catch(function () { $('list').innerHTML = '<section class="card"><p class="bad">Could not load contests. Check your connection and reload.</p></section>'; });
  }

  var cfg = window.RW_PARTNER_CONFIG && window.RW_PARTNER_CONFIG.firebase;
  try {
    if (window.firebase && cfg) {
      if (!firebase.apps.length) firebase.initializeApp(cfg);
      auth = firebase.auth();
      auth.onAuthStateChanged(function (u) {
        user = u || null;
        $('meOut').hidden = !!u; $('meIn').hidden = !u;
        if (u) $('meIn').innerHTML = 'Signed in as <b>' + esc(u.email || u.displayName || 'you') + '</b>.' + (u.emailVerified ? '' : ' <span class="bad">Verify your email to enter or vote (check your inbox).</span>');
      });
      $('google').onclick = function () {
        var p = new firebase.auth.GoogleAuthProvider();
        auth.signInWithPopup(p).catch(function (e) { if (e && /popup/.test(e.code || '')) return auth.signInWithRedirect(p); $('meMsg').textContent = (e && e.message) || 'Sign-in did not complete.'; });
      };
      $('pwForm').onsubmit = function (e) { e.preventDefault(); auth.signInWithEmailAndPassword($('pwEmail').value.trim(), $('pwPass').value).catch(function () { $('meMsg').textContent = 'Sign-in failed. Check your email and password.'; }); };
    } else { $('meMsg').textContent = 'Sign-in could not load. You can still browse the contests.'; }
  } catch (e) { $('meMsg').textContent = 'Sign-in could not load. You can still browse the contests.'; }
  load();
})();
