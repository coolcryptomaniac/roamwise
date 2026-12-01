/* features/i18n/site-picker.js (RWSitePicker) — a small 🌐 language button for pages without their own menu.

   The main app (index.html) has a language menu wired to rwSetLang(); the ~340 other pages had none, so
   auto-translate.js could only follow a choice made on the main app. This adds a compact floating button
   (bottom-left) that opens the full list from RWI18n.langs and calls RWI18n.set(). Pages that already have a
   picker (#langMenu, #settingsLang, select[data-rw-lang-select]) get no button. RWSitePicker.open() is public, so a
   page's own bar (e.g. partner/join lang.js) can offer "More languages". Load after auto-translate.js. */
(function (W) {
  'use strict';
  var D = W.document, sheet = null, btn = null;

  function langs() { return (W.RWI18n && W.RWI18n.langs) || [['en', 'English', 'English'], ['hi', 'हिन्दी', 'Hindi']]; }
  function current() {
    try { return W.localStorage.getItem('rw_lang') || 'en'; } catch (e) { return 'en'; }
  }
  function choose(code) {
    close();
    if (W.RWI18n && typeof W.RWI18n.set === 'function') W.RWI18n.set(code);
    else if (typeof W.rwSetLang === 'function') W.rwSetLang(code);
    label();
  }
  function label() {
    if (!btn) return;
    var c = current(), L = langs().filter(function (l) { return l[0] === c; })[0];
    btn.querySelector('span').textContent = L && c !== 'en' ? L[1] : 'भाषा · Language';
  }
  function close() { if (sheet) { sheet.remove(); sheet = null; } }
  function open() {
    if (sheet) { close(); return; }
    var c = current();
    sheet = D.createElement('div');
    sheet.className = 'notranslate rw-lang-sheet';
    sheet.setAttribute('translate', 'no');
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-label', 'Choose language / भाषा चुनें');
    sheet.style.cssText = 'position:fixed;left:12px;bottom:calc(64px + env(safe-area-inset-bottom));z-index:2147481001;width:min(320px,calc(100vw - 24px));max-height:60vh;overflow:auto;padding:8px;border-radius:16px;background:rgba(24,20,36,.97);color:#f6f1e7;box-shadow:0 14px 36px rgba(0,0,0,.45);font:14px/1.3 system-ui,sans-serif';
    sheet.innerHTML = langs().map(function (l) {
      var on = l[0] === c;
      return '<button type="button" data-l="' + l[0] + '" lang="' + l[0] + '" aria-pressed="' + on + '" style="display:flex;width:100%;justify-content:space-between;gap:10px;align-items:center;min-height:44px;padding:8px 12px;border:0;border-radius:10px;cursor:pointer;text-align:left;background:' + (on ? '#f5c542' : 'transparent') + ';color:' + (on ? '#1a1022' : 'inherit') + ';font:inherit"><b style="font-weight:600">' + l[1] + '</b><small style="opacity:.75">' + l[2] + '</small></button>';
    }).join('');
    sheet.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('[data-l]');
      if (b) choose(b.getAttribute('data-l'));
    });
    D.body.appendChild(sheet);
    var first = sheet.querySelector('[aria-pressed="true"]') || sheet.querySelector('button');
    if (first) first.focus();
  }
  function hasOwnPicker() {
    return !!W.RW_NO_SITE_PICKER || !!D.querySelector('#langMenu, #settingsLang, select[data-rw-lang-select], [data-rw-no-site-picker]');
  }
  function mount() {
    W.RWSitePicker = { open: open, close: close };
    D.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
    D.addEventListener('click', function (e) {
      if (sheet && !sheet.contains(e.target) && (!btn || !btn.contains(e.target)) && !(e.target.closest && e.target.closest('[data-rw-more-langs]'))) close();
    });
    if (hasOwnPicker()) return;
    btn = D.createElement('button');
    btn.type = 'button';
    btn.className = 'notranslate rw-lang-fab';
    btn.setAttribute('translate', 'no');
    btn.setAttribute('aria-label', 'Language / भाषा');
    btn.style.cssText = 'position:fixed;left:12px;bottom:calc(12px + env(safe-area-inset-bottom));z-index:2147481000;display:flex;gap:6px;align-items:center;min-height:40px;padding:6px 12px;border:1px solid rgba(255,255,255,.18);border-radius:999px;background:rgba(24,20,36,.88);color:#f6f1e7;font:600 13px/1 system-ui,sans-serif;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,.3)';
    btn.innerHTML = '<b aria-hidden="true">🌐</b><span></span>';
    btn.addEventListener('click', open);
    D.body.appendChild(btn);
    label();
    W.addEventListener('storage', label);
  }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', mount); else mount();
})(window);
