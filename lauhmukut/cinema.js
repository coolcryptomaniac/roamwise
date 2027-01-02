/* /lauhmukut/ : packs, sign-in before payment, and the buyer's own titles. Prices and access come from the server
 * (worker/handlers/cinema.js); this page never sends a price. Server text is set with textContent only. */
(function () {
  'use strict';
  var API = 'https://roamwise-api.founder-f53.workers.dev';
  var $ = function (id) { return document.getElementById(id); };
  var el = function (t, c, x) { var n = document.createElement(t); if (c) n.className = c; if (x != null) n.textContent = x; return n; };
  var inr = function (p) { return '₹' + (p / 100).toLocaleString('en-IN'); };
  var when = function (iso) { return new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }); };
  var ID_RE = /^RWC-[A-HJKMNP-Z2-9]{12}$/;
  var extras = window.RWCinemaExtras.start({ $: $, el: el, api: API });
  var chat = window.RWCinemaChat({ api: function (p, b) { return api(p, b); }, base: API, when: when });
  var auth = null, user = null, cat = null, pick = null, busy = false, code = '';
  /* A ticket link is /lauhmukut/#code=LM… . The code sits after the # so it never reaches a server log, and it is kept on this phone through sign-in. */
  try { var hm = /[#&]code=([A-Za-z0-9-]{6,20})/.exec(location.hash); if (hm) { sessionStorage.setItem('rwCinemaCode', hm[1].toUpperCase()); history.replaceState(null, '', location.pathname + location.search); } code = sessionStorage.getItem('rwCinemaCode') || ''; } catch (e) { code = hm ? hm[1] : ''; }
  function forget() { code = ''; try { sessionStorage.removeItem('rwCinemaCode'); } catch (e) { /* not kept */ } }
  function signInBox(title) { $('coTitle').textContent = title; $('signin').hidden = false; $('payForm').hidden = true; $('checkout').hidden = false; $('checkout').scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  function claim() {
    $('claim').hidden = !code; if (!code) return;
    $('claimInfo').textContent = user ? 'Add this Lauh-Mukut ticket to ' + user.email + '? It works once and stays on that account.' : 'Someone sent you a ticket for Lauh-Mukut. Sign in, and it is added to your account. Nothing to pay.';
    $('claimBtn').textContent = user ? 'Add to my account' : 'Sign in to add it'; $('claimOther').hidden = !user;
  }
  function redeem(c) {
    return api('/cinema/redeem', { code: c, name: user.displayName || '' }).then(function (r) { if (r.ok || (r.status < 500 && r.status !== 429 && r.status !== 401)) forget(); return mine().then(function () { if (!code) claim(); }).then(function () { if (r.ok) $('mine').scrollIntoView({ behavior: 'smooth' }); return { ok: r.ok, text: r.body.message || 'Could not add that ticket. Please try again.' }; }); }, function () { return { ok: false, text: 'No connection. Your code is safe; please try again.' }; });
  }
  $('claimBtn').onclick = function () {
    if (!user) return signInBox('Sign in to add your ticket');
    var b = this; b.disabled = true; redeem(code).then(function (r) { b.disabled = false; $('claimMsg').textContent = r.text; if (!code) { notice(r.text); claim(); } });
  };
  $('claimOther').onclick = function () { auth.signOut().then(function () { signInBox('Sign in to add your ticket'); }); };
  if (/Instagram|FBAN|FBAV|FB_IAB|Snapchat|Line\//.test(navigator.userAgent)) $('inapp').hidden = false;
  $('inappCopy').onclick = function () { var b = this, u = location.origin + location.pathname + (code ? '#code=' + code : ''); (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(function () { b.textContent = 'Copied. Paste it in your browser.'; }, function () { b.textContent = u; }); };
  function giftRow(g) {
    var it = el('div', 'item'), t = el('div'), b = el('button', 'btn', 'Share'), u = 'https://roamwise.co.in/lauhmukut/#code=' + g.code; b.type = 'button'; b.disabled = g.used;
    t.append(el('p', '', 'Gift: ' + g.label), el('p', 'muted', g.used ? 'Opened by your friend.' : 'Code ' + g.code + '. Works once, for one person.'));
    b.onclick = function () { var d = { title: 'A film for you', text: 'I got you a ticket for Lauh-Mukut, a Kumaoni fantasy film. Open this to add it:', url: u }; if (navigator.share) return navigator.share(d).catch(function () {}); (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(function () { b.textContent = 'Link copied'; }, function () { t.append(el('p', '', u)); }); };
    it.append(t, b); return it;
  }

  function token() { return user ? user.getIdToken() : Promise.reject(new Error('signed out')); }
  function api(path, body) {
    return (user ? token() : Promise.resolve('')).then(function (t) {
      var h = t ? { authorization: 'Bearer ' + t } : {}; if (body) h['content-type'] = 'application/json';
      return fetch(API + path, { method: body ? 'POST' : 'GET', headers: h, body: body ? JSON.stringify(body) : undefined });
    }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (b) { return { ok: r.ok, status: r.status, body: b }; }); });
  }
  var chapters = {};
  var player = window.RWCinemaPlayer({ api: api, token: token, onEnd: function (a) { if (a === 'lauh-mukut') { $('reviews').scrollIntoView({ behavior: 'smooth' }); if (!$('revForm').hidden) $('revText').focus(); } } });
  fetch('chapters.json').then(function (r) { return r.ok ? r.json() : {}; }).then(function (j) { chapters = j || {}; }).catch(function () {});
  function drawChapters(asset) {
    var list = Array.isArray(chapters[asset]) ? chapters[asset] : [], box = $('chapterList'); box.replaceChildren();
    list.forEach(function (c) { var b = el('button', 'chip', player.clock(c[0]) + ' · ' + c[1]); b.type = 'button'; b.onclick = function () { player.seek(Number(c[0])); $('stage').scrollIntoView({ behavior: 'smooth' }); }; box.append(b); });
    $('chapters').hidden = !list.length;
  }
  /* ---- Premiere page extras: countdown, share, sticky ticket bar, sections that fade in ---- */
  document.documentElement.classList.add('js');
  var owned = false, tick = 0;
  function countdown(iso) {
    var at = Date.parse(iso || ''); if (!isFinite(at)) return;
    var two = function (n) { return (n < 10 ? '0' : '') + n; };
    function draw() {
      var left = Math.floor((at - Date.now()) / 1000);
      if (left <= 0) { clearInterval(tick); $('premiereNote').textContent = cat && cat.late ? 'Opening very soon' : 'Now showing'; document.querySelector('.clock').hidden = true; return; }
      $('pDays').textContent = Math.floor(left / 86400); $('pHrs').textContent = two(Math.floor(left / 3600) % 24); $('pMin').textContent = two(Math.floor(left / 60) % 60); $('pSec').textContent = two(left % 60);
    }
    $('premiereNote').textContent = 'Premiere ' + new Date(at).toLocaleString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });
    $('premiere').hidden = false; draw(); tick = setInterval(draw, 1000);
  }
  $('share').onclick = function () {
    var d = { title: 'Lauh-Mukut: The Iron Crown of Kumaon', text: 'A Kumaoni fantasy film made in Almora. Watch it with me:', url: location.origin + location.pathname }, b = this;
    if (navigator.share) return navigator.share(d).catch(function () {});
    (navigator.clipboard ? navigator.clipboard.writeText(d.url) : Promise.reject()).then(function () { b.textContent = 'Link copied'; }, function () { b.textContent = d.url; });
  };
  function buybar() {
    var hero = document.querySelector('.hero'), buy = $('buy'), r = buy.getBoundingClientRect();
    var show = !owned && $('stage').hidden && hero.getBoundingClientRect().bottom < 0 && (r.top > innerHeight || r.bottom < 0);
    if ($('buybar').hidden === show) $('buybar').hidden = !show;
  }
  addEventListener('scroll', buybar, { passive: true });
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }); }, { rootMargin: '0px 0px -8% 0px' });
    document.querySelectorAll('.rv').forEach(function (n) { io.observe(n); });
  } else document.querySelectorAll('.rv').forEach(function (n) { n.classList.add('in'); });
  function stars(n) { return '★★★★★'.slice(0, n) + '☆☆☆☆☆'.slice(0, 5 - n); }
  function drawReviews() {
    return fetch(API + '/cinema/reviews').then(function (r) { return r.json(); }).then(function (d) {
      $('revSum').textContent = d.count ? d.average + ' out of 5 from ' + d.count + (d.count === 1 ? ' viewer' : ' viewers') : 'No reviews yet. Be the first after you watch.';
      var box = $('revList'); box.replaceChildren();
      (d.reviews || []).forEach(function (r) { var it = el('div', 'item'), t = el('div'); var h = el('p', '', stars(r.stars) + '  ' + r.name); h.setAttribute('aria-label', r.stars + ' out of 5, ' + r.name); if (r.first) h.append(el('i', 'bd', 'First night')); t.append(h); if (r.text) t.append(el('p', 'muted', r.text)); window.RWCinemaExtras.showMedia(t, r, API); if (r.reply) t.append(el('p', 'reply', 'Mohit replied: ' + r.reply)); it.append(t); box.append(it); });
    }).catch(function () { $('revSum').textContent = 'Reviews could not load.'; });
  }
  /* On premiere night the page looks again by itself when the chat or the film is due, spread over half a minute so everyone does not ask at once. */
  function watchClock() {
    [cat.chatFrom, cat.premiereAt].forEach(function (iso) { var ms = Date.parse(iso) - Date.now(); if (ms > 0 && ms < 24 * 3600000) setTimeout(function () { api('/cinema/catalogue').then(function (r) { if (r.ok) { cat = r.body; drawPacks(); mine(); } }); }, ms + 20000 + Math.random() * 30000); });
  }
  function notice(t) { $('notice').textContent = t || ''; $('notice').hidden = !t; }
  function err(t) { $('err').textContent = t || ''; }
  /* The day after (or on) an ISO time, in India, such as "1 Feb". */
  function day(iso, plus) { return new Date(Date.parse(iso) + (plus || 0) * 86400000).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' }); }
  function span(h, film) { if (film) return '48 hours from your first Play'; return h >= 8760 ? 'open for 1 year' : 'open for ' + h + ' hours'; }

  function drawPacks() {
    var box = $('packs'); box.replaceChildren();
    $('logline').textContent = cat.title.logline; $('meta').textContent = cat.title.language + '. ' + cat.title.credit;
    if (cat.festEndsAt && cat.open && !cat.preorder && cat.packs.some(function (p) { return p.sellable; })) { $('fest').textContent = 'Launch prices until ' + when(cat.festEndsAt) + '.'; $('fest').hidden = false; }
    $('intl').hidden = !cat.international;
    if (cat.preorder) { $('preNote').textContent = 'Pre-order and your film opens at the premiere, ' + when(cat.premiereAt) + '. Watch then or on any day in the 30 days after. If it has not opened within ' + cat.refundDays + ' days of that date, you get a full refund.'; $('preNote').hidden = false; }
    window.RWCinemaShow.plan(cat, inr);
    cat.packs.forEach(function (p) {
      var can = cat.open && p.sellable, pre = p.pricePaise < p.launchPaise, c = el('article', 'pack'); c.id = 'pack-' + p.id;
      c.append(el('h3', '', p.label));
      /* While a pack is not on sale the price is shown as information only: launch prices, and the pre-order price if one applies. */
      var pr = el('p', 'price', inr(p.pricePaise)); pr.style.margin = 0;
      if (pre) pr.append(el('small', 'pre', 'Pre-order price, ' + Math.round((1 - p.pricePaise / p.launchPaise) * 100) + '% off'), el('small', '', inr(p.launchPaise) + ' from the premiere' + (p.laterPaise > p.launchPaise ? ', ' + inr(p.laterPaise) + ' from ' + day(cat.festEndsAt, 1) : '')));
      else if (p.laterPaise > p.pricePaise) pr.append(el('small', '', inr(p.laterPaise) + ' afterwards'));
      var ul = el('ul'); p.items.forEach(function (i) { ul.append(el('li', '', i.kind === 'call' ? i.label + ', to be booked within 90 days' : i.label + ', ' + span(i.hours, i.id === 'lauh-mukut'))); });
      if (p.limited) ul.append(el('li', '', 'Only a few each month, so every call gets full attention.'));
      var b = el('button', 'btn', can ? (pre ? 'Pre-order' : 'Get this') : cat.preorder ? 'Opens soon' : 'Coming soon'); b.type = 'button'; b.disabled = !can; b.setAttribute('aria-label', b.textContent + ': ' + p.label);
      b.onclick = function () { choose(p); };
      c.append(pr, ul, b); box.append(c);
    });
  }
  function choose(p) {
    pick = p; err(''); who();
    document.querySelectorAll('.pack').forEach(function (n) { n.classList.toggle('on', n.id === 'pack-' + p.id); });
    $('coTitle').textContent = p.label + ' · ' + inr(p.pricePaise); $('pay').textContent = 'Pay ' + inr(p.pricePaise);
    $('device').hidden = !!(window.Hls && window.Hls.isSupported());
    $('checkout').hidden = false; $('checkout').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  function who() {
    $('who').textContent = user ? (user.email || 'Signed in') : ''; $('signout').hidden = !user;
    $('signin').hidden = !!user; $('payForm').hidden = !user || !pick; if (user && !pick) $('checkout').hidden = true; claim();
    if (user && !$('name').value) $('name').value = user.displayName || '';
  }
  function mine() {
    $('revForm').hidden = !user;
    if (!user) { owned = false; chat.leave(); chat.show(false, cat); $('mine').hidden = true; $('notesBox').hidden = true; $('callBox').hidden = true; $('chapters').hidden = true; return Promise.resolve([]); }
    return api('/cinema/me').then(function (r) {
      if (!r.ok) throw new Error('x');
      var list = r.body.access || [], gifts = r.body.gifts || [], box = $('mineList'); box.replaceChildren(); $('giftList').replaceChildren.apply($('giftList'), gifts.map(giftRow));
      if (!list.length && !gifts.length) box.append(el('p', 'muted', 'No open ticket on ' + (user.email || 'this account') + '. If you bought with another email, sign out below and sign in with that one.'));
      list.forEach(function (a) {
        var it = el('div', 'item'), t = el('div'); t.append(el('p', '', a.label), el('p', 'muted', a.opensAt ? 'Booked. Opens ' + when(a.opensAt) + '. Your 48 hours start when you press Play.' : a.started === false ? 'Ready. Start by ' + when(a.endsAt) + '. Your 48 hours begin when you press Play.' : 'Open until ' + when(a.endsAt)));
        var b = el('button', 'btn', a.opensAt ? 'Booked ✓' : a.kind === 'notes' ? 'Read' : a.kind === 'call' ? 'Book the call' : '▶ Play'); b.type = 'button'; b.disabled = !!a.opensAt; b.setAttribute('aria-label', b.textContent + ': ' + a.label);
        b.onclick = a.kind === 'notes' ? notes : a.kind === 'call' ? function () { $('callBox').hidden = false; $('callBox').scrollIntoView({ behavior: 'smooth' }); $('callTimes').focus(); }
          : function () { if (a.started === false && window.Hls && window.Hls.isSupported() && !window.confirm('Start the film now? Your 48 hours begin.')) return; $('stage').hidden = false; $('stage').scrollIntoView({ behavior: 'smooth' }); drawChapters(a.id); player.open(a.id).then(function () { if (a.started === false) mine(); }); };
        it.append(t, b); box.append(it);
      });
      $('mine').hidden = false; owned = list.some(function (x) { return x.kind === 'video'; }); buybar(); chat.show(owned, cat); return list;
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
    sdk().then(function () { return api('/cinema/order', { pack: pick.id, name: $('name').value, phone: $('phone').value, gift: $('gift').checked }); }).then(function (r) {
      if (!r.ok) { if (r.body.error === 'already_yours') mine(); throw new Error(r.body.message || 'Could not start the payment. No money was taken.'); }
      return window.Cashfree({ mode: r.body.environment === 'production' ? 'production' : 'sandbox' }).checkout({ paymentSessionId: r.body.payment_session_id, redirectTarget: '_self' });
    }).catch(function (x) { err(x.message); $('abroad').open = true; }).then(function () { busy = false; $('pay').disabled = false; });
  };
  function follow(id) {
    var tries = 0;
    notice('Checking your payment…');
    (function poll() {
      api('/cinema/order/' + id + '/status').then(function (r) {
        if (r.ok && r.body.giftCode) { notice('Payment confirmed. Your gift code is ' + r.body.giftCode + '. Press Share below to send it. Order ' + id + '.'); history.replaceState(null, '', location.pathname); return mine().then(function () { $('giftList').scrollIntoView({ behavior: 'smooth', block: 'center' }); }); }
        if (r.ok && r.body.status === 'paid') { notice('Payment confirmed. Enjoy ' + r.body.label + '. Order ' + id + '.'); history.replaceState(null, '', location.pathname); return mine(); }
        if (!r.ok && r.status < 500) return notice(r.body.message);
        if (r.ok && r.body.status !== 'awaiting_payment') return notice(r.body.status === 'refunded' ? 'This order was refunded. The money goes back the way you paid.' : 'This payment did not go through and no ticket was opened. If money left your account, it comes back by itself or your ticket appears here. Order ' + id + '.');
        if (++tries < 40) return setTimeout(poll, 3000);
        notice('We have not seen the payment yet. If money left your account, reopen this page in a few minutes. Order ' + id + '.');
      }).catch(function () { if (++tries < 40) setTimeout(poll, 6000); });
    })();
  }

  $('passForm').onsubmit = function (e) {
    e.preventDefault(); var m = $('passMsg');
    var c = $('passCode').value.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (c.length < 6) { m.textContent = 'Type the code as it was sent to you.'; return; }
    if (!user) { code = c; try { sessionStorage.setItem('rwCinemaCode', c); } catch (x) { /* kept on this page only */ } claim(); m.textContent = 'Sign in, then press Add to my account.'; return signInBox('Sign in to add your ticket'); }
    $('passSend').disabled = true; m.textContent = '';
    redeem(c).then(function (r) { m.textContent = r.text; if (r.ok) $('passCode').value = ''; $('passSend').disabled = false; });
  };
  $('revForm').onsubmit = function (e) {
    e.preventDefault(); var pickd = document.querySelector('input[name=stars]:checked'); $('revSend').disabled = true; $('revMsg').textContent = '';
    extras.upload(token, function (t) { $('revMsg').textContent = t; }).then(function (media) { return api('/cinema/review', { stars: Number(pickd ? pickd.value : 0), text: $('revText').value, media: media }); }).then(function (r) { $('revMsg').textContent = r.body.message || 'Could not post the review. Please try again.'; if (r.ok) { extras.clear(); drawReviews(); } })
      .catch(function (x) { $('revMsg').textContent = (x && x.shown) || 'Could not post the review. Please try again.'; }).then(function () { $('revSend').disabled = false; });
  };
  $('callForm').onsubmit = function (e) {
    e.preventDefault(); $('callSend').disabled = true; $('callMsg').textContent = '';
    api('/cinema/call', { times: $('callTimes').value, topic: $('callTopic').value }).then(function (r) { $('callMsg').textContent = r.body.message || 'Could not send the request. Please try again.'; if (r.ok) $('callForm').hidden = true; })
      .catch(function () { $('callMsg').textContent = 'Could not send the request. Please try again.'; }).then(function () { $('callSend').disabled = false; });
  };
  claim(); if (code) $('claim').scrollIntoView({ block: 'center' });
  drawReviews();
  api('/cinema/catalogue').then(function (r) { if (!r.ok) throw new Error('x'); cat = r.body; drawPacks(); countdown(cat.premiereAt); chat.show(owned, cat); watchClock();
    var low = cat.packs.filter(function (p) { return cat.open && p.sellable; }).map(function (p) { return p.pricePaise; }).sort(function (x, y) { return x - y; })[0];
    $('buybarPrice').textContent = low ? 'Lauh-Mukut · ' + (cat.preorder ? 'pre-order from ' : 'from ') + inr(low) : 'Lauh-Mukut · coming soon'; $('buybarBtn').textContent = low ? 'Get ticket' : 'See tickets'; if (/^[a-z0-9.]+@roamwise\.co\.in$/.test(cat.enquiries || '')) { $('enq').textContent = cat.enquiries; $('enq').href = 'mailto:' + cat.enquiries; } }).catch(function () { $('packs').replaceChildren(el('p', 'muted', 'The cinema could not load. Please try again shortly.')); });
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
    $('pwForm').onsubmit = function (e) { e.preventDefault(); auth.signInWithEmailAndPassword($('pwEmail').value.trim(), $('pwPass').value).catch(function () { err('Sign-in failed. Check your email and password. If you usually press Continue with Google, use that.'); }); };
    $('pwNew').onclick = function () { var e = $('pwEmail').value.trim(), p = $('pwPass').value; err(''); if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) || p.length < 6) return err('Type your email and a password of at least 6 characters.'); auth.createUserWithEmailAndPassword(e, p).catch(function (x) { err(/already-in-use/.test((x && x.code) || '') ? 'This email already has an account. Press Sign in, or Continue with Google.' : 'Could not create the account. Please try again.'); }); };
    $('pwReset').onclick = function () { var e = $('pwEmail').value.trim(); if (!e) return err('Type your email first.'); auth.sendPasswordResetEmail(e).catch(function () {}).then(function () { err('If ' + e + ' has an account, a reset link is on its way.'); }); };
    $('signout').onclick = function () { auth.signOut(); };
  } catch (x) { notice('Sign-in could not load. Please reload the page.'); }
})();
