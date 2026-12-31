/* /media-shop/cinema/ : packs, sign-in before payment, and the buyer's own titles. Prices and access come from the server
 * (worker/handlers/cinema.js); this page never sends a price. Server text is set with textContent only. */
(function () {
  'use strict';
  var API = 'https://roamwise-api.founder-f53.workers.dev';
  var $ = function (id) { return document.getElementById(id); };
  var el = function (t, c, x) { var n = document.createElement(t); if (c) n.className = c; if (x != null) n.textContent = x; return n; };
  var inr = function (p) { return '₹' + (p / 100).toLocaleString('en-IN'); };
  var when = function (iso) { return new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }); };
  var ID_RE = /^RWC-[A-HJKMNP-Z2-9]{12}$/;
  var auth = null, user = null, cat = null, pick = null, busy = false;

  function token() { return user ? user.getIdToken() : Promise.reject(new Error('signed out')); }
  function api(path, body) {
    return (user ? token() : Promise.resolve('')).then(function (t) {
      var h = t ? { authorization: 'Bearer ' + t } : {}; if (body) h['content-type'] = 'application/json';
      return fetch(API + path, { method: body ? 'POST' : 'GET', headers: h, body: body ? JSON.stringify(body) : undefined });
    }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (b) { return { ok: r.ok, status: r.status, body: b }; }); });
  }
  var player = window.RWCinemaPlayer({ api: api, token: token });
  function notice(t) { $('notice').textContent = t || ''; $('notice').hidden = !t; }
  function err(t) { $('err').textContent = t || ''; }
  function span(h) { return h >= 8760 ? 'open for 1 year' : 'open for ' + h + ' hours'; }

  function drawPacks() {
    var box = $('packs'); box.replaceChildren();
    $('logline').textContent = cat.title.logline; $('meta').textContent = cat.title.language + '. ' + cat.title.credit;
    if (cat.festEndsAt && cat.open && cat.packs.some(function (p) { return p.ready; })) { $('fest').textContent = 'Launch prices until ' + when(cat.festEndsAt) + '.'; $('fest').hidden = false; }
    cat.packs.forEach(function (p) {
      var can = cat.open && p.ready, c = el('article', 'pack'); c.id = 'pack-' + p.id;
      c.append(el('h3', '', p.label));
      /* No price until it can really be bought: the launch price could end before then. */
      var pr = el('p', can ? 'price' : 'muted', can ? inr(p.pricePaise) : 'Price shown on release day'); pr.style.margin = 0;
      if (can && p.laterPaise > p.pricePaise) pr.append(el('small', '', inr(p.laterPaise) + ' afterwards'));
      var ul = el('ul'); p.items.forEach(function (i) { ul.append(el('li', '', i.label + ', ' + span(i.hours))); });
      var b = el('button', 'btn', can ? 'Get this' : 'Coming soon'); b.type = 'button'; b.disabled = !can; b.setAttribute('aria-label', b.textContent + ': ' + p.label);
      b.onclick = function () { choose(p); };
      c.append(pr, ul, b); box.append(c);
    });
  }
  function choose(p) {
    pick = p; err('');
    document.querySelectorAll('.pack').forEach(function (n) { n.classList.toggle('on', n.id === 'pack-' + p.id); });
    $('coTitle').textContent = p.label + ' · ' + inr(p.pricePaise); $('pay').textContent = 'Pay ' + inr(p.pricePaise);
    $('checkout').hidden = false; $('checkout').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  function who() {
    $('who').textContent = user ? (user.email || 'Signed in') : ''; $('signout').hidden = !user;
    $('signin').hidden = !!user; $('payForm').hidden = !user;
    if (user && !$('name').value) $('name').value = user.displayName || '';
  }
  function mine() {
    if (!user) { $('mine').hidden = true; $('notesBox').hidden = true; return Promise.resolve([]); }
    return api('/cinema/me').then(function (r) {
      var list = (r.ok && r.body.access) || [], box = $('mineList'); box.replaceChildren();
      list.forEach(function (a) {
        var it = el('div', 'item'), t = el('div'); t.append(el('p', '', a.label), el('p', 'muted', 'Open until ' + when(a.endsAt)));
        var b = el('button', 'btn', a.kind === 'notes' ? 'Read' : '▶ Play'); b.type = 'button'; b.setAttribute('aria-label', b.textContent + ': ' + a.label);
        b.onclick = a.kind === 'notes' ? notes : function () { $('stage').hidden = false; $('stage').scrollIntoView({ behavior: 'smooth' }); player.open(a.id); };
        it.append(t, b); box.append(it);
      });
      $('mine').hidden = !list.length; return list;
    });
  }
  function notes() {
    api('/cinema/notes').then(function (r) {
      if (!r.ok) return notice(r.body.message);
      $('notes').textContent = r.body.text; $('notesBox').hidden = false; $('notesBox').scrollIntoView({ behavior: 'smooth' });
      $('notesSave').onclick = function () { var a = el('a'); a.href = URL.createObjectURL(new Blob([r.body.text], { type: 'text/plain' })); a.download = 'Lauh-Mukut notes.txt'; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000); };
    }).catch(function () { notice('Could not load the notes. Please try again.'); });
  }
  function sdk() {
    return new Promise(function (ok, no) { if (window.Cashfree) return ok(); var s = el('script'); s.src = 'https://sdk.cashfree.com/js/v3/cashfree.js'; s.onload = ok; s.onerror = function () { no(new Error('Could not load the payment window. Please try again.')); }; document.head.append(s); });
  }
  $('payForm').onsubmit = function (e) {
    e.preventDefault(); if (busy || !pick) return;
    busy = true; $('pay').disabled = true; err('');
    sdk().then(function () { return api('/cinema/order', { pack: pick.id, name: $('name').value, phone: $('phone').value }); }).then(function (r) {
      if (!r.ok) { if (r.body.error === 'already_yours') mine(); throw new Error(r.body.message || 'Could not start the payment. No money was taken.'); }
      return window.Cashfree({ mode: r.body.environment === 'production' ? 'production' : 'sandbox' }).checkout({ paymentSessionId: r.body.payment_session_id, redirectTarget: '_self' });
    }).catch(function (x) { err(x.message); }).then(function () { busy = false; $('pay').disabled = false; });
  };
  function follow(id) {
    var tries = 0;
    notice('Checking your payment…');
    (function poll() {
      api('/cinema/order/' + id + '/status').then(function (r) {
        if (r.ok && r.body.status === 'paid') { notice('Payment confirmed. Enjoy ' + r.body.label + '. Order ' + id + '.'); history.replaceState(null, '', location.pathname); return mine(); }
        if (!r.ok && r.status < 500) return notice(r.body.message);
        if (r.ok && r.body.status !== 'awaiting_payment') return notice('This payment did not go through. No access was opened.');
        if (++tries < 40) return setTimeout(poll, 3000);
        notice('We have not seen the payment yet. If money left your account, reopen this page in a few minutes. Order ' + id + '.');
      }).catch(function () { if (++tries < 40) setTimeout(poll, 6000); });
    })();
  }

  api('/cinema/catalogue').then(function (r) { if (!r.ok) throw new Error('x'); cat = r.body; drawPacks(); }).catch(function () { $('packs').replaceChildren(el('p', 'muted', 'The cinema could not load. Please try again shortly.')); });
  var back = new URLSearchParams(location.search).get('order_id');
  if (!ID_RE.test(back || '')) back = null;
  if (back) notice('Sign in with the account you paid from to open your purchase.');
  try {
    if (!firebase.apps.length) firebase.initializeApp(window.RW_PARTNER_CONFIG.firebase);
    auth = firebase.auth();
    auth.onAuthStateChanged(function (u) {
      if (user && (!u || u.uid !== user.uid)) { player.stop(); $('stage').hidden = true; }
      user = u; who();
      if (u && back) { var id = back; back = null; follow(id); } 
      mine().catch(function () { notice('Could not load your purchases. Please reload the page.'); });
      if (!u && back) $('checkout').hidden = false;
    });
    $('google').onclick = function () { var p = new firebase.auth.GoogleAuthProvider(); auth.signInWithPopup(p).catch(function (x) { if (/popup-blocked/.test((x && x.code) || '')) return auth.signInWithRedirect(p); err('Sign-in did not finish. Please try again.'); }); };
    $('pwForm').onsubmit = function (e) { e.preventDefault(); auth.signInWithEmailAndPassword($('pwEmail').value.trim(), $('pwPass').value).catch(function () { err('Sign-in failed. Check your email and password.'); }); };
    $('signout').onclick = function () { auth.signOut(); };
  } catch (x) { notice('Sign-in could not load. Please reload the page.'); }
})();
