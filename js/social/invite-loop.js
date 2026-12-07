// @ts-nocheck
/* ==================== SOCIAL: INVITE LOOP (referral flywheel) ====================
   Makes every happy moment a chance to bring a friend, so growth does not depend on ad spend.

   The offer (server rules: worker/lib/referral-core.js, worker/handlers/referrals.js):
   - The friend gets a 10% welcome price on their first shop order (capped per product at the profit floor).
   - After the friend's first paid stay or shop order is final, BOTH get bonus coins: up to 10% of what the
     friend paid, at most the current tier. Coins are spend-only RoamWise credit, never cash.
   - The inviter gets one-time milestone bonuses at 3, 10 and 25 friends.

   What this file does in the browser (self-contained, works on the app and on /shop/):
   1. Remembers an invite code from ?ref=RWXXXXXXXX and shows the friend a small welcome bar.
   2. After sign-in, claims that code (unless js/payments/wallet-chip.js already does on this page)
      and caches the user's own code, so every share link carries it (js/pricing/referral.js rwShareLink).
   3. rwInviteOpen(context): a sheet with WhatsApp / share / copy and milestone progress.
   4. Nudges once a week at most, right after a trip plan is built or a shop order is confirmed. */
(function(){
  var W = window, D = document;
  var API = 'https://roamwise-api.founder-f53.workers.dev';
  var CODE_RE = /^RW[A-Z2-7]{8}$/, MINE = 'rw_my_ref', THEIRS = 'rw_ref_code', NUDGE = 'rw_invite_nudge';
  var WEEK = 7 * 864e5, DAY = 864e5;

  function ls(k, v){ try{ if(v === undefined) return W.localStorage.getItem(k); if(v === null) W.localStorage.removeItem(k); else W.localStorage.setItem(k, v); }catch(e){ return null; } }
  function readJ(k){ try{ return JSON.parse(ls(k) || 'null'); }catch(e){ return null; } }
  function user(){ try{ return W.firebase && W.firebase.apps && W.firebase.apps.length && W.firebase.auth().currentUser; }catch(e){ return null; } }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function toast(t){ try{ if(typeof W.showToast === 'function') return W.showToast(t); }catch(e){} }

  /* ---------- 1. remember an invite ---------- */
  function remember(){
    try{
      var c = (new URLSearchParams(location.search).get('ref') || '').toUpperCase();
      if(CODE_RE.test(c) && c !== (readJ(MINE) || {}).code) ls(THEIRS, c);
    }catch(e){ /* ignore */ }
  }

  /* ---------- 2. own code (cached a day) and claiming ---------- */
  W.rwMyRefCode = function(){ var m = readJ(MINE); return m && CODE_RE.test(m.code || '') ? m.code : ''; };
  function loadMine(token, force){
    var m = readJ(MINE);
    if(!force && m && m.at && Date.now() - m.at < DAY) return Promise.resolve(m);
    return fetch(API + '/referral/me', { headers: { authorization: 'Bearer ' + token } })
      .then(function(r){ return r.ok ? r.json() : null; })
      .then(function(d){
        if(!d || !d.ok || !d.enabled || !CODE_RE.test(d.code || '')) return null;
        var v = { code: d.code, link: d.link, coinsEach: d.coinsEach, welcomePct: d.welcomePct || 10, valueSharePct: d.valueSharePct || 10,
          rewarded: d.rewarded || 0, next: d.nextMilestone || null, at: Date.now() };
        ls(MINE, JSON.stringify(v)); return v;
      }).catch(function(){ return m; });
  }
  function claim(token){
    if(W.rwRefClaimer) return; /* wallet-chip.js claims on pages that load it */
    var code = ls(THEIRS); if(!CODE_RE.test(code || '')) return;
    fetch(API + '/referral/claim', { method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify({ code: code, device: ls('rw_devid') || '' }) })
      .then(function(r){ if(r.status !== 401 && r.status !== 403) ls(THEIRS, null); }).catch(function(){ /* next visit */ });
  }
  function onUser(u){
    if(!u) return;
    u.getIdToken().then(function(t){ claim(t); return loadMine(t); }).catch(function(){});
    var bar = D.getElementById('rwInviteWelcome'); if(bar) bar.remove();
  }

  /* ---------- the friend's welcome bar ---------- */
  function welcome(){
    var code = ls(THEIRS);
    if(!CODE_RE.test(code || '') || user() || ls('rw_invite_welcome_x') === code) return;
    fetch(API + '/referral/welcome?code=' + encodeURIComponent(code)).then(function(r){ return r.json(); }).then(function(d){
      if(!d || !d.live || user() || D.getElementById('rwInviteWelcome')) return;
      var b = D.createElement('div'); b.id = 'rwInviteWelcome'; b.setAttribute('role', 'status');
      b.style.cssText = 'position:fixed;left:10px;right:10px;bottom:calc(76px + env(safe-area-inset-bottom));z-index:9000;max-width:560px;margin:0 auto;background:#14141C;color:#F4F1EA;border:1px solid #E8BA6C;border-radius:14px;padding:12px 40px 12px 14px;font:13px/1.5 system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.35)';
      b.innerHTML = '<b style="color:#E8BA6C">🎁 A friend invited you to RoamWise.</b><br>Sign in to get ' + (d.welcomePct || 10) + '% off your first shop order. After your first trip or order, you both get bonus coins.'
        + '<div style="margin-top:8px"><button type="button" id="rwInviteSignIn" style="background:#E8BA6C;color:#14141C;border:0;border-radius:9px;padding:7px 14px;font-weight:800;cursor:pointer">Sign in</button></div>'
        + '<button type="button" aria-label="Close" id="rwInviteX" style="position:absolute;top:6px;right:8px;background:none;border:0;color:#F4F1EA;font-size:18px;cursor:pointer">×</button>';
      D.body.appendChild(b);
      D.getElementById('rwInviteX').onclick = function(){ ls('rw_invite_welcome_x', code); b.remove(); };
      D.getElementById('rwInviteSignIn').onclick = function(){
        if(typeof W.openAuth === 'function'){ b.remove(); W.openAuth(); }
        else location.href = '/wallet/?ref=' + encodeURIComponent(code);
      };
    }).catch(function(){ /* no bar */ });
  }

  /* ---------- 3. the invite sheet ---------- */
  var MSG = {
    trip: function(d){ return 'I just planned my trip on RoamWise (AI planner + verified stays in the Himalaya). Try it with my link: you get ' + d.welcomePct + '% off your first shop order and we both get coins after your first trip: '; },
    order: function(d){ return 'Just got my RoamWise merch from Almora. Use my link for ' + d.welcomePct + '% off your first order, and we both get coins: '; },
    _: function(d){ return 'Plan your next trip on RoamWise: AI planner, verified stays and Pahadi merch. Use my link for ' + d.welcomePct + '% off your first shop order, and we both get coins: '; }
  };
  function sheet(){
    var o = D.getElementById('rwInviteSheet'); if(o) return o;
    o = D.createElement('div'); o.id = 'rwInviteSheet';
    o.style.cssText = 'position:fixed;inset:0;z-index:9500;background:rgba(0,0,0,.6);display:flex;align-items:flex-end;justify-content:center';
    o.innerHTML = '<div role="dialog" aria-modal="true" aria-labelledby="rwInvT" style="background:#14141C;color:#F4F1EA;width:100%;max-width:520px;border-radius:18px 18px 0 0;padding:18px 18px calc(18px + env(safe-area-inset-bottom));font:14px/1.55 system-ui,sans-serif;border-top:2px solid #E8BA6C">'
      + '<div style="display:flex;justify-content:space-between;align-items:center"><b id="rwInvT" style="font-size:17px">🎁 Invite friends, earn together</b><button type="button" aria-label="Close" data-x style="background:none;border:0;color:#F4F1EA;font-size:22px;cursor:pointer">×</button></div>'
      + '<div id="rwInvBody" style="margin-top:8px"></div></div>';
    o.addEventListener('click', function(e){ if(e.target === o || e.target.hasAttribute('data-x')) o.remove(); });
    D.body.appendChild(o); return o;
  }
  function btn(label, bg, fg){ return '<button type="button" style="flex:1;min-width:120px;background:' + bg + ';color:' + fg + ';border:0;border-radius:11px;padding:11px 12px;font-weight:800;cursor:pointer">' + label + '</button>'; }
  function render(d, context){
    var body = D.getElementById('rwInvBody'); if(!body) return;
    var text = (MSG[context] || MSG._)(d) + d.link;
    var prog = '';
    if(d.next){
      var pct = Math.max(4, Math.round((d.rewarded / d.next.at) * 100));
      prog = '<div style="margin:12px 0 4px;font-size:12.5px;color:#cfc8b8">' + d.rewarded + ' friend' + (d.rewarded === 1 ? '' : 's') + ' joined through you · ' + d.next.left + ' more to unlock <b style="color:#E8BA6C">' + esc(d.next.name) + '</b> (+' + d.next.coins + ' coins)</div>'
        + '<div style="height:6px;background:#2A2A36;border-radius:4px;overflow:hidden"><div style="height:100%;width:' + pct + '%;background:#E8BA6C"></div></div>';
    }
    body.innerHTML = '<ul style="margin:6px 0 0;padding-left:18px">'
      + '<li>Your friend gets <b>' + d.welcomePct + '% off</b> their first shop order.</li>'
      + '<li>After their first stay or order is complete, you <b>both</b> get coins (up to ' + d.coinsEach + ' each).</li>'
      + '<li>Bonus coins at 3, 10 and 25 friends.</li></ul>' + prog
      + '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px">' + btn('WhatsApp', '#25D366', '#06210f') + btn('Share', '#E8BA6C', '#14141C') + btn('Copy link', '#2A2A36', '#F4F1EA') + '</div>'
      + '<p style="margin:10px 0 0;font-size:11.5px;color:#9c9585">Coins are RoamWise credit, valid 180 days, never cash. Self-referrals and duplicate accounts are not rewarded.</p>';
    var b = body.querySelectorAll('button');
    b[0].onclick = function(){ W.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener'); log(context, 'whatsapp'); };
    b[1].onclick = function(){ if(navigator.share) navigator.share({ text: text }).then(function(){ log(context, 'share'); }).catch(function(){}); else b[2].onclick(); };
    b[2].onclick = function(){ try{ navigator.clipboard.writeText(d.link); toast('Invite link copied'); b[2].textContent = 'Copied ✓'; }catch(e){ W.prompt('Copy your link', d.link); } log(context, 'copy'); };
  }
  function log(context, channel){ try{ if(typeof W.track === 'function') W.track('invite_' + channel); }catch(e){} }

  W.rwInviteOpen = function(context){
    var o = sheet(), body = D.getElementById('rwInvBody'), u = user();
    if(!u){
      body.innerHTML = '<p>Sign in to get your personal invite link. Your friends get ' + 10 + '% off their first shop order, and you both earn coins.</p>'
        + '<div style="display:flex;margin-top:12px">' + btn('Sign in', '#E8BA6C', '#14141C') + '</div>';
      body.querySelector('button').onclick = function(){ o.remove(); if(typeof W.openAuth === 'function') W.openAuth(); else location.href = '/wallet/'; };
      return;
    }
    body.textContent = 'Getting your invite link…';
    u.getIdToken().then(function(t){ return loadMine(t, true); }).then(function(d){
      if(d) render(d, context || '');
      else body.innerHTML = '<p>Verify your email to get your invite link. Open the sign-in screen and follow the verification email.</p>';
    }).catch(function(){ body.textContent = 'Could not reach RoamWise. Please try again.'; });
  };

  /* ---------- 4. gentle nudges at happy moments ---------- */
  function nudge(context){
    var n = readJ(NUDGE) || { at: 0, shown: 0 };
    if(!user() || n.shown >= 6 || Date.now() - n.at < WEEK || !W.rwMyRefCode()) return;
    ls(NUDGE, JSON.stringify({ at: Date.now(), shown: n.shown + 1 }));
    setTimeout(function(){ W.rwInviteOpen(context); }, 4000);
  }
  function hookTrip(){
    if(typeof W.badgeBump !== 'function' || W.badgeBump._rwInvite) return;
    var orig = W.badgeBump;
    W.badgeBump = function(kind){ var r = orig.apply(this, arguments); if(kind === 'trip') nudge('trip'); return r; };
    W.badgeBump._rwInvite = true;
  }
  function hookShop(){
    if(!/^\/shop\//.test(location.pathname) || !W.MutationObserver) return;
    new MutationObserver(function(){
      var t = D.querySelector('.thanks'); if(!t || t.querySelector('[data-rw-invite]')) return;
      var b = D.createElement('button'); b.type = 'button'; b.setAttribute('data-rw-invite', '1'); b.className = 'btn gold';
      b.style.marginTop = '10px'; b.textContent = '🎁 Invite a friend: they get 10% off';
      b.onclick = function(){ W.rwInviteOpen('order'); };
      t.appendChild(b); nudge('order');
    }).observe(D.body, { childList: true, subtree: true });
  }

  function init(){
    remember(); hookTrip(); hookShop();
    var tries = 0;
    (function waitAuth(){
      try{
        if(W.firebase && W.firebase.apps && W.firebase.apps.length && W.firebase.auth){ W.firebase.auth().onAuthStateChanged(onUser); return; }
      }catch(e){ /* auth not ready */ }
      if(++tries < 20) setTimeout(waitAuth, 500);
    })();
    setTimeout(welcome, 2500);
  }
  if(D.readyState === 'loading') D.addEventListener('DOMContentLoaded', init); else init();
})();
