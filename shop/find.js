/* Find things fast (5 Dec 2026, after Febin's "too cluttered" note):
 *  - search suggestions while typing: matching designs with a thumbnail, categories, and recent searches
 *  - Enter / pick a suggestion: filter the grid and scroll to it
 *  - category chips scroll to the grid, the sticky category bar sits right under the header (--top-h)
 *  - the 🌐 header button opens the language list (replaces the floating button that covered products)
 * Drawn with textContent only; images come from the catalogue shop.js already checked. */
(function () {
  'use strict';
  const S = window.RWShop;
  if (!S || !S.ready) return;
  const $ = (id) => document.getElementById(id);
  const el = (t, c, txt) => { const e = document.createElement(t); if (c) e.className = c; if (txt != null) e.textContent = txt; return e; };
  const top = document.querySelector('.top'), q = $('q'), grid = $('grid');
  const KEY = 'rwShopRecent';

  function setTop() { if (top) document.documentElement.style.setProperty('--top-h', top.offsetHeight + 'px'); }
  setTop(); addEventListener('resize', setTop);
  if (window.ResizeObserver && top) new ResizeObserver(setTop).observe(top);

  const lang = $('lang-open');
  if (lang) lang.addEventListener('click', (e) => { e.stopPropagation(); if (window.RWSitePicker && window.RWSitePicker.open) window.RWSitePicker.open(); });

  function toGrid() {
    const h = document.getElementById('all-h'); if (!h) return;
    const y = h.getBoundingClientRect().top + scrollY - ((top ? top.offsetHeight : 60) + ($('cats') ? $('cats').offsetHeight : 0) + 8);
    scrollTo({ top: Math.max(0, y), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  const cats = $('cats');
  if (cats) cats.addEventListener('click', (e) => { if (e.target.closest('button')) setTimeout(toGrid, 30); });

  const recent = () => { try { const r = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(r) ? r.filter((x) => typeof x === 'string').slice(0, 6) : []; } catch (_) { return []; } };
  function remember(term) {
    term = term.trim().slice(0, 40); if (term.length < 2) return;
    try { localStorage.setItem(KEY, JSON.stringify([term, ...recent().filter((x) => x.toLowerCase() !== term.toLowerCase())].slice(0, 6))); } catch (_) { /* private mode */ }
  }

  const box = el('div', 'suggest'); box.id = 'suggest'; box.hidden = true; box.setAttribute('role', 'listbox');
  if (q) { q.parentNode.append(box); q.setAttribute('aria-controls', 'suggest'); q.setAttribute('aria-autocomplete', 'list'); }
  /* 24 Dec 2026: 'couple' matched no product, so the chip led to an empty page. Chips are now also checked against the live
     catalogue before they are shown, and the next festival we have designs for gets its own chip while delivery is in time. */
  const POPULAR = ['hoodie', 'pahadi', 'ghughu', 'kumaon', 'buransh', 'mug', 'kids', 'guldaar'];
  let popOk = null;
  const popular = () => (popOk || (popOk = POPULAR.filter((t) => S.products().some((p) => S.matches(p, t)))));
  function festRow() {
    const SP = window.RWSpell, f = SP && SP.festivalChip(new Date(), S.arrivalWindow);
    if (!f || !S.products().some((p) => S.matches(p, f.term))) return null;
    return row(f.label, 'Order now, arrives in time', '', () => { q.value = f.term; go(f.term); });
  }
  let at = -1;

  function go(term) { box.hidden = true; S.search(term); remember(term); q.blur(); toGrid(); }
  function row(label, sub, img, onPick) {
    const b = el('button'); b.type = 'button'; b.setAttribute('role', 'option');
    if (img) { const i = el('img'); i.src = img; i.alt = ''; i.loading = 'lazy'; b.append(i); }
    b.append(el('span', '', label)); if (sub) b.append(el('small', '', sub));
    b.addEventListener('mousedown', (e) => e.preventDefault()); // keep focus so the click lands
    b.addEventListener('click', onPick); return b;
  }
  function draw() {
    const term = q.value.trim(); box.replaceChildren(); at = -1;
    if (!term) {
      const r = recent();
      if (r.length) { box.append(el('div', 'sg-h', 'Recent')); r.forEach((t) => box.append(row('🕘 ' + t, '', '', () => { q.value = t; go(t); }))); }
      const fr = festRow(); if (fr) { box.append(el('div', 'sg-h', 'Coming up'), fr); }
      box.append(el('div', 'sg-h', 'Popular searches')); popular().forEach((t) => box.append(row('🔥 ' + t, '', '', () => { q.value = t; go(t); })));
      box.hidden = false; return;
    }
    const all = S.products(); let hits = all.filter((p) => S.matches(p, term)), fixed = null;
    if (!hits.length && S.correct) { fixed = S.correct(term); if (fixed) hits = all.filter((p) => S.matches(p, fixed)); }
    if (!hits.length) { box.append(el('div', 'sg-h', 'No exact match: try')); popular().slice(0, 5).forEach((t) => box.append(row(t, '', '', () => { q.value = t; go(t); }))); box.hidden = false; return; }
    if (fixed) box.append(row('Showing results for “' + fixed + '”', hits.length.toLocaleString('en-IN') + ' items · no match for “' + term + '”', '', () => { q.value = fixed; go(fixed); }));
    else box.append(row('Search “' + term + '”', hits.length.toLocaleString('en-IN') + ' items', '', () => go(term)));
    const seen = new Set(), designs = [];
    for (const p of hits) { const k = p.title.toLowerCase(); if (!seen.has(k)) { seen.add(k); designs.push(p); } if (designs.length >= 6) break; }
    if (designs.length) {
      box.append(el('div', 'sg-h', 'Designs'));
      designs.forEach((p) => box.append(row(p.title, p.type + ' · ' + S.money(p.pricePaise), p.image, () => { remember(term); box.hidden = true; S.openProduct(p.id); })));
    }
    box.hidden = false;
  }
  if (q) {
    q.addEventListener('focus', () => S.ready.then(draw));
    q.addEventListener('input', () => S.ready.then(draw));
    q.addEventListener('blur', () => setTimeout(() => { box.hidden = true; }, 150));
    q.addEventListener('keydown', (e) => {
      const opts = [...box.querySelectorAll('button')];
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (box.hidden || !opts.length) return; e.preventDefault();
        at = (at + (e.key === 'ArrowDown' ? 1 : -1) + opts.length) % opts.length;
        opts.forEach((o, i) => o.setAttribute('aria-selected', String(i === at)));
      } else if (e.key === 'Enter') {
        e.preventDefault(); if (at >= 0 && opts[at]) opts[at].click(); else if (q.value.trim()) go(q.value);
      } else if (e.key === 'Escape') { box.hidden = true; }
    });
  }
  window.RWFind = { toGrid };
})();
