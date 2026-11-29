/* assets/forms/rw-human.js — shared "are you a person?" check for every RoamWise form (worker/handlers/captcha.js).
   Usage: RWHuman.mount(containerEl) once the form opens; await RWHuman.pass() just before saving → token string.
   The proof-of-work runs quietly in the background while the person fills the form; Turnstile is shown only when
   the Worker has a site key. Adds a hidden honeypot input bots tend to fill. */
(function (W) {
  'use strict';
  var API = ((W.RW_CONFIG && W.RW_CONFIG.workerUrl) || 'https://roamwise-api.founder-f53.workers.dev').replace(/\/+$/, '');
  var started = Date.now(), ch = null, nonce = null, work = null, tsToken = '', box = null, hp = null;
  function zeros(b) { var n = 0; for (var i = 0; i < b.length; i++) { if (b[i] === 0) { n += 8; continue; } n += Math.clz32(b[i]) - 24; break; } return n; }
  function solve(c) {
    var enc = new TextEncoder(), i = 0;
    return new Promise(function (res) {
      (function batch() {
        var jobs = [];
        for (var k = 0; k < 64; k++) { (function (n) { jobs.push(crypto.subtle.digest('SHA-256', enc.encode(c.salt + ':' + n)).then(function (h) { return zeros(new Uint8Array(h)) >= c.bits ? n : null; })); })(i++); }
        Promise.all(jobs).then(function (r) { var hit = r.filter(function (x) { return x !== null; })[0]; if (hit !== undefined) res(String(hit)); else setTimeout(batch, 0); });
      })();
    });
  }
  function start() {
    if (work) return work;
    work = fetch(API + '/captcha/challenge').then(function (r) { return r.json(); }).then(function (c) {
      ch = c;
      if (c.turnstileSiteKey && box) {
        var d = document.createElement('div'); d.className = 'cf-turnstile'; box.appendChild(d);
        W.rwTurnstileDone = function (t) { tsToken = t; };
        var s = document.createElement('script'); s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?onload=rwTurnstileLoad'; s.async = true;
        W.rwTurnstileLoad = function () { W.turnstile.render(d, { sitekey: c.turnstileSiteKey, callback: W.rwTurnstileDone, theme: 'dark' }); };
        document.head.appendChild(s);
      }
      return solve(c).then(function (n) { nonce = n; });
    }).catch(function () { work = null; });
    return work;
  }
  W.RWHuman = {
    mount: function (el) {
      box = el; started = Date.now();
      if (el && !hp) { hp = document.createElement('input'); hp.type = 'text'; hp.name = 'website_url'; hp.tabIndex = -1; hp.autocomplete = 'off'; hp.setAttribute('aria-hidden', 'true'); hp.style.cssText = 'position:absolute;left:-9999px;width:1px;height:1px;opacity:0'; el.appendChild(hp); }
      if (el && !el.querySelector('.rwh-note')) el.insertAdjacentHTML('beforeend', '<p class="rwh-note" style="font-size:11.5px;opacity:.75;margin:6px 0 0">🛡️ Quiet check that you are a person, no puzzles. Protects owners from spam sign-ups.</p>');
      start();
    },
    pass: function () {
      return (start() || Promise.resolve()).then(function () {
        if (!ch || nonce == null) throw Error('Security check could not load. Check your connection and try again.');
        if (ch.turnstileSiteKey && !tsToken) throw Error('Please complete the quick security check above the button.');
        return fetch(API + '/captcha/verify', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ salt: ch.salt, ts: ch.ts, sig: ch.sig, nonce: nonce, hp: hp ? hp.value : '', ms: Date.now() - started, turnstile: tsToken }) });
      }).then(function (r) { return r.json(); }).then(function (j) {
        ch = null; nonce = null; work = null;                     // single use: the next save fetches a fresh challenge
        if (!j.ok) { start(); throw Error(j.error === 'too_fast' ? 'That was very fast. Please check your details once more, then send again.' : (j.message || 'Security check failed. Please try again.')); }
        return j.pass;
      });
    }
  };
})(window);
