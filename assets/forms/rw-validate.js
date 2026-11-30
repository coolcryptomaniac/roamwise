/* assets/forms/rw-validate.js — live, friendly field checks for every RoamWise form (30 Nov 2026).
 * Drop in with <script src="/assets/forms/rw-validate.js" defer></script>. No setup needed:
 * - The rule for each field comes from its type, autocomplete, inputmode, name or id (email, phone,
 *   WhatsApp, links, Instagram, names, places, PIN, IFSC, UPI, GSTIN, PAN, bank account).
 *   A field can name its rule with data-rw-rule="pin" or opt out with data-rw-rule="none".
 * - Required fields must be filled; optional fields are checked only when something is typed.
 * - Errors show under the field after the first blur and clear as the person fixes them.
 * - A form (or a button with data-rw-submit) cannot be sent while a field is wrong: the event is
 *   stopped in the capture phase, before the page's own handler, and the first wrong field gets focus.
 * The server still re-checks everything; this only saves people a round trip. */
(function () {
  'use strict';
  if (window.RWValidate) return;
  var NO_LINK = /(https?:\/\/|www\.)/i;
  var RULES = {
    email: { re: /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,24}$/i, msg: 'Enter an email like name@example.com.' },
    phone: { test: function (v) { var d = v.replace(/[\s()\-.]/g, ''); return /^(\+?91|0)?[6-9]\d{9}$/.test(d) || /^\+[1-9]\d{7,14}$/.test(d); }, msg: 'A 10-digit Indian mobile (starts with 6–9), or + and your country code.' },
    url: { re: /^https:\/\/[^\s<>"']+\.[^\s<>"']{2,}$/i, fix: function (v) { return /^https?:\/\//i.test(v) ? v.replace(/^http:/i, 'https:') : 'https://' + v; }, msg: 'Paste a full link that starts with https://' },
    instagram: { re: /^https:\/\/(www\.)?instagram\.com\/[A-Za-z0-9._]{1,30}\/?(\?\S*)?$/, fix: function (v) { v = v.trim(); if (/^@?[A-Za-z0-9._]{1,30}$/.test(v)) return 'https://instagram.com/' + v.replace(/^@/, ''); return /^https?:\/\//i.test(v) ? v.replace(/^http:/i, 'https:') : 'https://' + v; }, msg: 'Your Instagram handle or profile link, like @yourname.' },
    name: { re: /^[\p{L}\p{M} .'\-]{2,100}$/u, msg: 'Letters only, as on your ID (2–100).' },
    place: { re: /^[\p{L}\p{M} .,'()\-]{2,80}$/u, msg: 'A town or place name in letters, like Almora.' },
    business: { test: function (v) { return /^[\p{L}\p{M}\p{N} .,'&()\-\/+]{2,120}$/u.test(v) && /\p{L}/u.test(v) && !NO_LINK.test(v); }, msg: 'Use the real name (letters and numbers, no links).' },
    pin: { re: /^[1-9]\d{5}$/, msg: 'PIN code has 6 digits and does not start with 0.' },
    ifsc: { re: /^[A-Z]{4}0[A-Z0-9]{6}$/, up: true, msg: 'IFSC has 11 characters, like SBIN0001234.' },
    upi: { re: /^[\w.\-]{2,256}@[a-zA-Z][a-zA-Z0-9.\-]{1,64}$/, msg: 'UPI ID looks like name@okaxis.' },
    gstin: { re: /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, up: true, msg: 'GSTIN has 15 characters, like 05ABCDE1234F1Z5.' },
    pan: { re: /^[A-Z]{5}\d{4}[A-Z]$/, up: true, msg: 'PAN looks like ABCDE1234F.' },
    account: { re: /^\d{9,18}$/, strip: /\s/g, msg: 'Bank account number has 9–18 digits.' },
    vehicle: { re: /^[A-Z]{2}[ -]?\d{1,2}[ -]?[A-Z]{0,3}[ -]?\d{1,4}$|^\d{2}BH\d{4}[A-Z]{1,2}$/, up: true, msg: 'Registration like UK01AB1234.' },
    text: { test: function (v) { return /\p{L}/u.test(v) && !NO_LINK.test(v) && !/[<>]/.test(v); }, msg: 'Please write this in words (no links).' },
  };
  function ruleFor(el) {
    var named = el.getAttribute('data-rw-rule');
    if (named) return named === 'none' ? null : RULES[named] ? named : null;
    var t = (el.type || '').toLowerCase(), ac = (el.getAttribute('autocomplete') || '').toLowerCase(), im = (el.getAttribute('inputmode') || '').toLowerCase();
    var key = ((el.name || '') + ' ' + (el.id || '')).toLowerCase();
    if (['checkbox', 'radio', 'file', 'hidden', 'submit', 'button', 'number', 'date', 'time', 'range', 'color', 'password'].indexOf(t) >= 0) return null;
    if (el.tagName === 'SELECT') return null;
    if (t === 'email' || ac === 'email') return 'email';
    if (/instagram|insta\b/.test(key)) return 'instagram';
    if (t === 'tel' || ac === 'tel' || /whatsapp|phone|mobile/.test(key)) return 'phone';
    if (t === 'url' || im === 'url' || /website|portfolio|profile|link|url/.test(key)) return 'url';
    if (/ifsc/.test(key)) return 'ifsc';
    if (/\bvpa\b|upi/.test(key)) return 'upi';
    if (/gstin/.test(key)) return 'gstin';
    if (/\bpan\b/.test(key)) return 'pan';
    if (/\bacct\b|account(?!.*last)/.test(key) && !/last4|holder/.test(key)) return 'account';
    if (/pin(code)?\b|postal/.test(key)) return 'pin';
    if (/vehicle.?reg|regno/.test(key)) return 'vehicle';
    if (ac === 'name' || /(^|\s)(full)?name\b|owner|holder/.test(key) && !/business|studio|property|brand|place|company/.test(key)) return el.tagName === 'TEXTAREA' ? null : 'name';
    if (ac === 'organization' || /business|studio|property|brand|company/.test(key)) return 'business';
    if (/^address-level/.test(ac) || /\b(city|town|place|state|village|district)\b/.test(key)) return 'place';
    if (el.tagName === 'TEXTAREA') return null;
    return el.required ? 'text' : null;
  }
  function holder(el) { return el.closest('label, .field, .ob-f') || el.parentNode; }
  function show(el, msg) {
    var h = holder(el), e = h && h.querySelector('.rwv-err');
    el.setAttribute('aria-invalid', msg ? 'true' : 'false');
    el.classList.toggle('rwv-bad', !!msg);
    if (msg) {
      if (!e) { e = document.createElement('span'); e.className = 'rwv-err'; e.setAttribute('role', 'alert'); e.style.cssText = 'display:block;color:#ff8a8a;font-size:12.5px;margin-top:4px;font-weight:600'; h.appendChild(e); }
      e.textContent = msg;
    } else if (e) e.remove();
  }
  function check(el, quiet) {
    if (el.disabled || el.closest('[hidden]')) return true;
    var name = ruleFor(el), v = (el.value || '').trim(), r = name && RULES[name];
    if (!v) { var bad = el.required && el.type !== 'checkbox'; if (!quiet) show(el, bad ? 'This is needed.' : ''); return !bad; }
    if (!r) { if (!quiet) show(el, ''); return true; }
    if (r.up) v = v.toUpperCase();
    if (r.strip) v = v.replace(r.strip, '');
    if (r.fix) v = r.fix(v);
    var ok = r.test ? r.test(v) : r.re.test(v);
    if (ok && !quiet && v !== el.value.trim() && (r.up || r.fix)) el.value = v;
    if (!quiet) show(el, ok ? '' : r.msg);
    return ok;
  }
  function fields(root) { return Array.prototype.slice.call((root || document).querySelectorAll('input, textarea')); }
  function checkAll(root) {
    var first = null;
    fields(root).forEach(function (el) { if (!check(el) && !first) first = el; });
    var boxes = (root || document).querySelectorAll('input[type=checkbox][required]');
    Array.prototype.forEach.call(boxes, function (b) { if (!b.checked && !b.closest('[hidden]') && !first) first = b; });
    if (first) { try { first.focus({ preventScroll: true }); first.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { first.focus(); } }
    return !first;
  }
  var touched = typeof WeakSet === 'function' ? new WeakSet() : { add: function () {}, has: function () { return true; } };
  document.addEventListener('blur', function (e) { var el = e.target; if (el && el.matches && el.matches('input, textarea') && !el.closest('[data-rw-novalidate]')) { touched.add(el); check(el); } }, true);
  document.addEventListener('input', function (e) { var el = e.target; if (el && el.matches && el.matches('input, textarea') && touched.has(el) && !el.closest('[data-rw-novalidate]')) check(el); }, true);
  document.addEventListener('submit', function (e) {
    var f = e.target; if (!f || f.closest('[data-rw-novalidate]')) return;
    if (!checkAll(f)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest && e.target.closest('[data-rw-submit]'); if (!b) return;
    var scope = b.getAttribute('data-rw-submit'), root = (scope && document.querySelector(scope)) || b.closest('form, main, section') || document;
    if (!checkAll(root)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  window.RWValidate = { rules: RULES, ruleFor: ruleFor, check: check, checkAll: checkAll };
})();
