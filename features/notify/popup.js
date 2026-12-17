/* features/notify/popup.js (RWPopup) — the in-app pop-up for anything that arrives while RoamWise is open:
   a push received in the foreground (Android or web), a new collab like or match, a "near you" pick.
   Slides down from the top on any screen, tap to open (RoamWise links only), swipe up or wait to dismiss.
   One at a time; a short queue; nothing is stored. Also RWMatchNudge: checks RoamWise Match at most every
   3 hours for signed-in members and pops up "collab likes waiting" / "new match". */
(function (W) {
  'use strict';
  var D = W.document, q = [], showing = false;
  var CSS = '.rwp{position:fixed;left:50%;top:calc(10px + env(safe-area-inset-top));z-index:2147483000;width:min(440px,calc(100vw - 20px));transform:translate(-50%,-140%);transition:transform .45s cubic-bezier(.2,1.3,.4,1),opacity .3s;opacity:0;'
    + 'display:flex;gap:12px;align-items:center;padding:12px 14px;border-radius:18px;background:rgba(24,20,36,.94);backdrop-filter:blur(14px);color:#f6f1e7;box-shadow:0 18px 40px rgba(0,0,0,.45),0 0 0 1px rgba(255,255,255,.08);font-family:Outfit,system-ui,sans-serif;cursor:pointer;touch-action:pan-x}'
    + '.rwp-logo{width:42px;height:42px;object-fit:contain;border-radius:11px;flex:none;border:1px solid #d9a85f;background:#101323}.rwp.on{transform:translate(-50%,0);opacity:1}.rwp i{font-style:normal;font-size:26px;flex:none;width:42px;height:42px;display:grid;place-items:center;border-radius:12px;background:linear-gradient(135deg,#f5c542,#ff6b8b)}'
    + '.rwp b{display:block;font-size:14.5px}.rwp span{display:block;font-size:13px;color:#cfc7dc;line-height:1.35;margin-top:2px}.rwp em{margin-left:auto;font-style:normal;color:#f5c542;font-weight:700;font-size:13px;flex:none}'
    + '.rwp::after{content:"";position:absolute;left:14px;right:14px;bottom:5px;height:2px;border-radius:2px;background:#f5c542;transform-origin:left;animation:rwp-t var(--d,6s) linear forwards;opacity:.6}@keyframes rwp-t{to{transform:scaleX(0)}}'
    + '@media (prefers-reduced-motion:reduce){.rwp{transition:none}.rwp::after{animation:none}}';
  function safe(url) {
    var u = String(url || '');
    if (/^\/[^/\\]/.test(u)) return u;
    return /^https:\/\/(www\.)?roamwise\.co\.in(\/|$)/.test(u) ? u : '';
  }
  function style() { if (D.getElementById('rwpCss')) return; var s = D.createElement('style'); s.id = 'rwpCss'; s.textContent = CSS; D.head.appendChild(s); }
  function next() {
    if (showing || !q.length || !D.body) return;
    showing = true; style();
    var m = q.shift(), n = D.createElement('div'), dur = m.ms || 6000;
    n.className = 'rwp'; n.setAttribute('role', 'status'); n.style.setProperty('--d', dur + 'ms');
    var ic = D.createElement(m.branded?'img':'i'); if(m.branded){ic.className='rwp-logo';ic.src='/assets/img/roamwise-logo-176.webp';ic.alt='RoamWise';}else ic.textContent=m.icon||'🔔';
    var tx = D.createElement('div'), b = D.createElement('b'), s = D.createElement('span');
    b.textContent = String(m.title || 'RoamWise').slice(0, 90); s.textContent = String(m.body || '').slice(0, 160);
    tx.appendChild(b); if (m.body) tx.appendChild(s);
    n.appendChild(ic); n.appendChild(tx);
    var href = safe(m.url);
    if (href) { var e = D.createElement('em'); e.textContent = m.cta || 'Open'; n.appendChild(e); }
    D.body.appendChild(n);
    try { if (m.urgent && W.navigator.vibrate) W.navigator.vibrate(12); } catch (x) { /* no haptics */ }
    var gone = false, y0 = null;
    function done() { if (gone) return; gone = true; n.classList.remove('on'); W.setTimeout(function () { n.remove(); showing = false; next(); }, 350); }
    n.addEventListener('click', function () { done(); if (href) W.location.href = href; });
    n.addEventListener('touchstart', function (e) { y0 = e.touches[0].clientY; }, { passive: true });
    n.addEventListener('touchmove', function (e) { if (y0 != null && e.touches[0].clientY - y0 < -25) done(); }, { passive: true });
    W.requestAnimationFrame(function () { n.classList.add('on'); });
    W.setTimeout(done, dur);
  }
  function show(m) { if (!m || (!m.title && !m.body)) return; if (q.length < 4) q.push(m); next(); }
  /* A push payload (Capacitor or FCM web) as a pop-up. */
  function fromPush(n) {
    n = n || {}; var data = n.data || {}, note = n.notification || n;
    var cat = data.rw_category || '';
    show({ branded:true, urgent:cat==='safety', title: note.title, body: note.body, url: data.rw_url || data.url, icon: cat === 'partner' ? '🤝' : cat === 'travel' ? '🧭' : cat === 'offers' ? '🎁' : cat === 'safety' ? '⚠️' : cat === 'booking' ? '🧾' : '🔔' });
  }
  W.RWPopup = { show: show, fromPush: fromPush, _safe: safe };

  /* ---- RoamWise Match nudge ---- */
  var API = (W.RW_API_BASE || 'https://roamwise-api.founder-f53.workers.dev').replace(/\/+$/, ''), KEY = 'rw_match_nudge_v1', EVERY = 3 * 3600e3;
  function read() { try { return JSON.parse(W.localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; } }
  function write(v) { try { W.localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* private mode */ } }
  function user() { try { return W.firebase && W.firebase.auth && W.firebase.auth().currentUser; } catch (e) { return null; } }
  function check() {
    if (/\/creators\/(swipe|matches)\.html/.test(W.location.pathname)) return;
    var s = read(), now = Date.now(), u = user();
    if (!u) {
      if (!s.intro && now - (s.firstSeen || (s.firstSeen = now, write(s), now)) > 60e3) {
        s.intro = now; write(s);
        show({ icon: '💞', title: 'New: RoamWise Match', body: 'Creators and stays, swipe to collab. Contacts unlock only on a mutual yes.', url: '/creators/swipe.html', cta: 'Try it', ms: 7000 });
      }
      return;
    }
    if (now - (s.at || 0) < EVERY) return;
    s.at = now; write(s);
    u.getIdToken().then(function (t) { return W.fetch(API + '/match/me', { headers: { authorization: 'Bearer ' + t } }); })
      .then(function (r) { return r.json(); }).then(function (m) {
        if (!m || !m.linked || !m.waiting) return;
        var st = read(), inc = m.waiting.incoming || 0, mut = m.waiting.mutual || 0;
        if (mut > (st.mutual || 0)) show({ icon: '🎉', title: "It's a match!", body: 'You have ' + mut + ' mutual collab' + (mut > 1 ? 's' : '') + '. Contact cards are unlocked.', url: '/creators/matches.html', cta: 'See' });
        else if (inc > (st.incoming || 0)) show({ icon: '💛', title: inc + ' collab like' + (inc > 1 ? 's' : '') + ' waiting', body: 'Someone wants to work with you. Swipe to see who.', url: '/creators/swipe.html', cta: 'Swipe' });
        st.incoming = inc; st.mutual = mut; write(st);
      }).catch(function () { /* offline: try later */ });
  }
  W.RWMatchNudge = { check: check };
  function later() { W.setTimeout(check, 12000); }
  if (D.readyState === 'complete') later(); else W.addEventListener('load', later);
  D.addEventListener('visibilitychange', function () { if (D.visibilityState === 'visible') W.setTimeout(check, 2500); });
})(window);
