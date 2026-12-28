/* RoamWise shop extras (3 Dec 2026, Flipkart/Amazon-style): collection carousels, recently viewed, wishlist,
 * compare (up to 3), zoom viewer (pinch / drag / wheel), offers + delivery estimate + share in the product sheet,
 * in-feed promo cards. Works on top of shop.js through window.RWShop; everything is kept on this device only.
 * Text is set with textContent; images only from the catalogue (already checked by shop.js). */
(function () {
  'use strict';
  const S = window.RWShop;
  if (!S || !S.ready) return;
  const $ = (id) => document.getElementById(id);
  const el = (t, c, txt) => { const e = document.createElement(t); if (c) e.className = c; if (txt != null) e.textContent = txt; return e; };
  const store = {
    get(k) { try { const v = JSON.parse(localStorage.getItem(k) || '[]'); return Array.isArray(v) ? v.filter((x) => /^[a-z0-9-]{1,80}$/.test(x)) : []; } catch (_) { return []; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v.slice(0, 40))); } catch (_) { /* private mode */ } },
  };
  const WISH = 'rwShopWish', SEEN = 'rwShopSeen';
  let compare = [];

  /* ---------- carousels (horizontal rails) ---------- */
  function mini(p) {
    const b = el('button', 'mini'); b.type = 'button'; b.setAttribute('aria-label', p.full + ', ' + S.money(p.pricePaise));
    const im = el('img'); im.src = p.image; im.alt = ''; im.loading = 'lazy'; im.width = 180; im.height = 225;
    const cap = el('span', 'mini-cap'); cap.append(el('b', '', p.title), el('small', '', p.type + ' · ' + S.money(p.pricePaise)));
    b.append(im, cap); b.addEventListener('click', () => S.openProduct(p.id)); return b;
  }
  function rail(id, title, sub, list) {
    if (list.length < 2) return null;
    const s = el('section', 'shelf plus-rail'); s.id = id;
    const head = el('div', 'shelf-head'); head.append(el('h2', '', title)); if (sub) head.append(el('span', 'muted', sub));
    const r = el('div', 'rail'); list.slice(0, 16).forEach((p) => r.append(mini(p)));
    const prev = el('button', 'rail-nav prev', '‹'), next = el('button', 'rail-nav next', '›'); prev.type = next.type = 'button';
    prev.setAttribute('aria-label', 'Scroll left'); next.setAttribute('aria-label', 'Scroll right');
    prev.addEventListener('click', () => r.scrollBy({ left: -r.clientWidth * 0.9, behavior: 'smooth' }));
    next.addEventListener('click', () => r.scrollBy({ left: r.clientWidth * 0.9, behavior: 'smooth' }));
    s.append(head, prev, r, next); return s;
  }
  function oneOfEachDesign(list) { const seen = new Set(); return list.filter((p) => !seen.has(p.title) && seen.add(p.title)); }
  function rails() {
    const all = S.products();
    const anchor = $('popular-shelf'); if (!anchor) return;
    document.querySelectorAll('.plus-rail').forEach((x) => x.remove());
    const by = (fn) => oneOfEachDesign(all.filter(fn));
    const seen = store.get(SEEN).map((id) => S.find(id)).filter(Boolean);
    const wish = store.get(WISH).map((id) => S.find(id)).filter(Boolean);
    const blocks = [
      rail('rail-seen', '👀 Recently viewed', '', seen),
      rail('rail-wish', '♡ Your wishlist', 'Saved on this device', wish),
      rail('rail-film', '🎬 From our film', 'Premium film drop', by((p) => p.collection === 'film' && /oversized|hoodie/i.test(p.type))),
      rail('rail-new', '✨ New in', 'Women\'s, kids, scarves, home & more', by((p) => /women|kids|scarf|stole|bandana|cushion|canvas|bottle|notebook|polo|varsity/i.test(p.type))),
      rail('rail-slogans', '😂 Pahadi slogans', 'Kumaoni, Hindi & English lines only pahadis fully get', by((p) => p.collection === 'slogans')),
      rail('rail-rave', '⚡ Rave Series', '', by((p) => p.collection === 'rave')),
      rail('rail-kumaon', '🏔 Kumaon', '', by((p) => p.collection === 'kumaon')),
      rail('rail-travel', '🧭 Travel India', '', by((p) => p.collection === 'travel')),
      rail('rail-gift', '🎁 Gifts under ₹699', 'Mugs, notebooks, bandanas and more', oneOfEachDesign(all.filter((p) => p.pricePaise <= 69900 && !/^book/.test(p.type)))),
      rail('rail-books', '📚 Books by Mohit Pandey', 'Printed and shipped to you', all.filter((p) => /^book/i.test(p.type))),
    ].filter(Boolean);
    /* 5 Dec 2026 tidy-up: only "recently viewed" and "wishlist" stay above the grid; the collection rails
       move below it under one heading, so the products are no longer ten swipes down on a phone. */
    const mine = blocks.filter((b) => b.id === 'rail-seen' || b.id === 'rail-wish'), browse = blocks.filter((b) => !mine.includes(b));
    if (mine.length) anchor.after(...mine);
    const below = document.querySelector('.ads') || $('bulk');
    if (browse.length && below) {
      document.querySelectorAll('.browse-h').forEach((x) => x.remove());
      const h = el('h2', 'browse-h plus-rail', 'Browse by collection'); below.before(h, ...browse);
    } else if (browse.length) anchor.after(...browse);
  }

  /* ---------- wishlist + compare on cards, promo cards in the grid ---------- */
  const PROMOS = [
    ...(Date.now() < Date.parse('2027-01-17') ? [{ ad: '/shop/ads/ad-ghughutiya.webp', href: '/shop/?q=kauva', alt: 'Ghughutiya drop: order by 5 January' }] : []),
    { ad: '/shop/ads/ad-slogans.webp', href: '/shop/?col=slogans', alt: 'New drop: Pahadi slogans, 27 designs. 10% off with code ROAMWISE10' },
    { ad: '/shop/ads/ad-rave-hoodie.webp', href: '/shop/?col=rave', alt: 'Rave to Passion KumAIonyX hoodie' },
    { ad: '/shop/ads/ad-couple.webp', href: '/shop/?col=slogans', alt: 'Couple goals: matching sets for two' },
    { ad: '/shop/ads/ad-squad.webp', href: '#bulk', alt: 'Squad goals: order 10+ and save up to 20%' },
    { t: '10% off your first order', s: 'Use code ROAMWISE10 at checkout', href: '/shop/?code=ROAMWISE10', img: '/shop/img/kumaionyx-drop.webp' },
    { t: 'RoamWise Media', s: 'Music, our film and books', href: '/media-shop/', img: '/shop/img/film-drop.webp' },
    { t: 'Your design, our print', s: 'Upload your art; price and mockup in a day', href: '#custom', img: '/shop/img/blank-tee.webp' },
    { ad: '/shop/ads/ad-hair-sweet.webp', href: '/shop/?col=slogans', alt: 'My hair is sweet: baal mithai oversized tee' },
    { t: 'Bulk orders · 10+ items', s: '10% to 20% off automatically', href: '#bulk', img: '/shop/img/hoodie.jpg' },
    { ad: '/shop/ads/ad-kumaon-heaven.webp', href: '/shop/?cat=women', alt: "Kumaon is heaven: women's crop tops from ₹649" },
    { ad: '/shop/ads/ad-mirror.webp', href: '/shop/?cat=women', alt: "Mirror, mirror: women's crop tops" },
    { ad: '/shop/ads/ad-shoulder.webp', href: '/shop/?cat=tees', alt: 'Turn heads going away: back-print oversized tees' },
  ];
  /* ---------- campaign banners: fade every 5 s (paused on hover / reduced motion), dots to pick ---------- */
  (function banners() {
    const box = document.getElementById('ad-banners'); if (!box) return;
    box.querySelectorAll('a[data-until]').forEach((a) => { if (Date.now() > Date.parse(a.dataset.until)) a.remove(); }); // seasonal drops end on their own
    const slides = [...box.querySelectorAll('a')], dots = box.querySelector('.ad-dots'); if (slides.length < 2) return;
    let i = 0, hold = false;
    const show = (n) => { i = (n + slides.length) % slides.length; slides.forEach((a, k) => a.classList.toggle('on', k === i)); [...dots.children].forEach((b, k) => b.setAttribute('aria-selected', String(k === i))); };
    slides.forEach((_, k) => { const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-label', 'Campaign ' + (k + 1)); b.addEventListener('click', () => show(k)); dots.append(b); });
    show(0);
    box.addEventListener('mouseenter', () => { hold = true; }); box.addEventListener('mouseleave', () => { hold = false; });
    const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduce) setInterval(() => { if (!hold && !document.hidden) show(i + 1); }, 5000);
  })();

  /* ---------- video ad: plays (muted) only while on screen; tap for sound ---------- */
  (function reel() {
    const v = document.getElementById('ad-reel'), b = document.getElementById('ad-sound'); if (!v) return;
    const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if ('IntersectionObserver' in window && !reduce) {
      new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { v.preload = 'auto'; v.play().catch(() => {}); } else v.pause(); }), { threshold: 0.4 }).observe(v);
    }
    if (b) b.addEventListener('click', () => { v.muted = !v.muted; if (!v.muted) v.play().catch(() => {}); b.setAttribute('aria-pressed', String(!v.muted)); b.textContent = v.muted ? '🔇 Tap for sound' : '🔊 Sound on'; });
  })();

  function decorate() {
    const grid = $('grid'); if (!grid) return;
    if (grid.dataset.decorating) return; grid.dataset.decorating = '1';
    try { decorateNow(grid); } finally { delete grid.dataset.decorating; }
  }
  function decorateNow(grid) {
    const wish = new Set(store.get(WISH));
    grid.querySelectorAll('.card[data-product-id]:not([data-plus])').forEach((c) => {
      c.dataset.plus = '1'; const id = c.dataset.productId;
      const h = el('button', 'wish', wish.has(id) ? '♥' : '♡'); h.type = 'button'; h.setAttribute('aria-pressed', String(wish.has(id))); h.setAttribute('aria-label', 'Save to wishlist');
      h.addEventListener('click', (e) => { e.stopPropagation(); toggleWish(id, h); });
      const cmp = el('label', 'cmp'); const box = el('input'); box.type = 'checkbox'; box.checked = compare.includes(id); box.setAttribute('aria-label', 'Compare');
      box.addEventListener('change', () => toggleCompare(id, box)); cmp.append(box, document.createTextNode(' Compare'));
      const ph = c.querySelector('.ph'); if (ph) ph.append(h);
      const info = c.querySelector('.info'); if (info) info.append(cmp);
    });
    /* one promo card after every 12 products */
    grid.querySelectorAll('.promo-card').forEach((x) => x.remove());
    const cards = [...grid.querySelectorAll('.card[data-product-id]')];
    for (let i = 11, n = 0; i < cards.length; i += 12, n++) {
      const pr = PROMOS[n % PROMOS.length];
      const a = el('a', 'card promo-card' + (pr.ad ? ' ad-card' : '')); a.href = pr.href;
      const im = el('img'); im.src = pr.ad || pr.img; im.alt = pr.alt || ''; im.loading = 'lazy';
      if (pr.ad) { a.append(im); cards[i].after(a); continue; }
      const t = el('div', 'promo-text'); t.append(el('p', 'eyebrow', 'RoamWise'), el('b', '', pr.t), el('small', '', pr.s), el('span', 'btn gold small-btn', 'Explore'));
      a.append(im, t); cards[i].after(a);
    }
  }
  function toggleWish(id, btn) {
    const w = store.get(WISH); const on = !w.includes(id);
    store.set(WISH, on ? [id, ...w] : w.filter((x) => x !== id));
    if (btn) { btn.textContent = on ? '♥' : '♡'; btn.setAttribute('aria-pressed', String(on)); }
    rails();
  }
  function toggleCompare(id, box) {
    if (box.checked) { if (compare.length >= 3) { box.checked = false; flash('Compare up to 3 items'); return; } compare.push(id); }
    else compare = compare.filter((x) => x !== id);
    bar();
  }
  function bar() {
    let b = $('cmp-bar');
    if (!b) { b = el('div', 'cmp-bar'); b.id = 'cmp-bar'; document.body.append(b); }
    b.replaceChildren(); b.hidden = !compare.length;
    if (!compare.length) return;
    b.append(el('span', '', compare.length + ' selected'));
    const go = el('button', 'btn gold', 'Compare'); go.type = 'button'; go.disabled = compare.length < 2; go.addEventListener('click', showCompare);
    const clr = el('button', 'linkish', 'Clear'); clr.type = 'button'; clr.addEventListener('click', () => { compare = []; document.querySelectorAll('.cmp input').forEach((x) => { x.checked = false; }); bar(); });
    b.append(go, clr);
  }
  function showCompare() {
    const items = compare.map((id) => S.find(id)).filter(Boolean);
    const sheet = sheetBox('cmp-sheet', 'Compare');
    const tbl = el('table', 'cmp-table'); const rows = [
      ['', (p) => { const im = el('img'); im.src = p.image; im.alt = ''; return im; }],
      ['Design', (p) => p.title], ['Product', (p) => p.type], ['Price', (p) => S.money(p.pricePaise)],
      ['Sizes / options', (p) => p.variants.map((v) => v.label.split('·').pop().trim()).join(', ')],
      ['Label', (p) => (p.tier === 'hot' ? 'Bestseller' : p.tier === 'premium' ? 'Premium' : '—')],
      ['Delivery', () => 'Printed in 3–5 days · 5–8 days to you'],
      ['', (p) => { const b = el('button', 'btn gold', 'View'); b.type = 'button'; b.addEventListener('click', () => { close(sheet); S.openProduct(p.id); }); return b; }],
    ];
    rows.forEach(([label, f]) => { const tr = el('tr'); tr.append(el('th', '', label)); items.forEach((p) => { const td = el('td'); const v = f(p); if (typeof v === 'string') td.textContent = v; else td.append(v); tr.append(td); }); tbl.append(tr); });
    sheet.body.append(tbl); open(sheet);
  }

  /* ---------- generic sheet ---------- */
  function sheetBox(id, title) {
    let s = $(id); if (s) s.remove();
    s = el('div', 'sheet'); s.id = id; s.hidden = true; s.setAttribute('role', 'dialog'); s.setAttribute('aria-modal', 'true'); s.setAttribute('aria-label', title);
    const card = el('div', 'sheet-card'); const x = el('button', 'x', '✕'); x.type = 'button'; x.setAttribute('aria-label', 'Close'); x.addEventListener('click', () => close(s));
    const body = el('div', 'plus-body'); body.append(el('h2', '', title)); card.append(x, body); s.append(card); document.body.append(s);
    s.addEventListener('click', (e) => { if (e.target === s) close(s); });
    s.body = body; return s;
  }
  function open(s) { s.hidden = false; document.body.style.overflow = 'hidden'; }
  function close(s) { s.hidden = true; if (![...document.querySelectorAll('.sheet')].some((x) => !x.hidden)) document.body.style.overflow = ''; }
  function flash(msg) { let t = $('plus-toast'); if (!t) { t = el('div', 'plus-toast'); t.id = 'plus-toast'; t.setAttribute('role', 'status'); document.body.append(t); } t.textContent = msg; t.classList.add('on'); setTimeout(() => t.classList.remove('on'), 1800); }

  /* ---------- zoom viewer: tap the product photo; pinch, drag, double-tap or wheel to zoom ---------- */
  function zoom(src) {
    const s = sheetBox('zoom', 'Zoom'); s.classList.add('zoom-sheet');
    const stage = el('div', 'zoom-stage'); const im = el('img'); im.src = src; im.alt = 'Zoomed product photo'; stage.append(im); s.body.append(stage);
    let z = 1, x = 0, y = 0, pts = new Map(), d0 = 0, z0 = 1, last = null;
    const apply = () => { im.style.transform = `translate(${x}px,${y}px) scale(${z})`; };
    const clamp = () => { z = Math.min(5, Math.max(1, z)); if (z === 1) { x = 0; y = 0; } apply(); };
    stage.addEventListener('wheel', (e) => { e.preventDefault(); z *= e.deltaY < 0 ? 1.15 : 0.87; clamp(); }, { passive: false });
    stage.addEventListener('dblclick', () => { z = z > 1 ? 1 : 2.5; clamp(); });
    stage.addEventListener('pointerdown', (e) => { stage.setPointerCapture(e.pointerId); pts.set(e.pointerId, e); last = e; if (pts.size === 2) { const [a, b] = [...pts.values()]; d0 = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); z0 = z; } });
    stage.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, e);
      if (pts.size === 2) { const [a, b] = [...pts.values()]; const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); if (d0) { z = z0 * d / d0; clamp(); } }
      else if (z > 1 && last) { x += e.clientX - last.clientX; y += e.clientY - last.clientY; apply(); }
      last = e;
    });
    const up = (e) => { pts.delete(e.pointerId); if (pts.size < 2) d0 = 0; last = null; };
    stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
    open(s);
  }

  /* ---------- arrival window (10 Dec 2026): Amazon / Flipkart show a date, not a duration ----------
   * Same promise as the text it replaces: printed in 3–5 working days (Sundays off), then 5–8 days in transit.
   * A festival line appears only when even the LATEST date lands before it, so it never over-promises. */
  const FESTIVALS = [['12-25', '🎄 In time for Christmas'], ['01-01', '🎉 In time for New Year'], ['01-13', '🔥 In time for Lohri'], ['01-14', '🪁 In time for Makar Sankranti / Ghughutiya'], ['01-26', '🇮🇳 In time for Republic Day'], ['02-14', '💝 In time for Valentine’s Day']];
  function addWorkdays(d, n) { const x = new Date(d); while (n > 0) { x.setDate(x.getDate() + 1); if (x.getDay() !== 0) n--; } return x; }
  function arrivalWindow(now) {
    const early = addWorkdays(now, 3), late = addWorkdays(now, 5);
    early.setDate(early.getDate() + 5); late.setDate(late.getDate() + 8);
    const f = (d) => d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
    let festival = '';
    for (const [md, text] of FESTIVALS) {
      const [m, d] = md.split('-').map(Number);
      let day = new Date(now.getFullYear(), m - 1, d);
      if (day < now) day = new Date(now.getFullYear() + 1, m - 1, d);
      if (day - now > 28 * 864e5) continue; /* only festivals in the next 4 weeks */
      if (late < day) { festival = text; break; }
    }
    return { early, late, label: f(early) + ' – ' + f(late), festival };
  }
  S.arrivalWindow = arrivalWindow;

  /* ---------- gift deadline (17 Dec 2026): Amazon / Flipkart run "order by X for delivery before Diwali" banners ----------
   * The last day an order placed today-or-later still has its LATEST arrival date before the festival, using the same
   * arrivalWindow promise, so the strip never claims more than the product sheet does. Nearest live deadline wins. */
  function giftDeadline(now) {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let best = null;
    for (const [md, text] of FESTIVALS) {
      const [m, d] = md.split('-').map(Number);
      let day = new Date(today.getFullYear(), m - 1, d);
      if (day <= today) day = new Date(today.getFullYear() + 1, m - 1, d);
      if (day - today > 35 * 864e5) continue;
      let last = null;
      for (let x = new Date(today); x < day; x.setDate(x.getDate() + 1)) { if (arrivalWindow(new Date(x.getFullYear(), x.getMonth(), x.getDate(), 10)).late < day) last = new Date(x); else break; }
      if (!last) continue;
      if (!best || last < best.last) best = { last, day, icon: text.split(' ')[0], name: text.replace(/^\S+\s+In time for\s+/, ''), isToday: +last === +today };
    }
    return best;
  }
  S.giftDeadline = giftDeadline;
  function deadlineStrip() {
    const g = giftDeadline(new Date()), cats = $('cats');
    if (!g || !cats || $('gift-deadline')) return;
    const f = (d) => d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
    const p = el('p', 'gift-deadline'); p.id = 'gift-deadline'; p.setAttribute('role', 'note');
    p.append(document.createTextNode(g.icon + ' ' + g.name + ' (' + f(g.day) + ') gifts: '), el('b', '', g.isToday ? 'order today' : 'order by ' + f(g.last)), document.createTextNode(' to have them in time.'));
    cats.after(p);
  }

  /* ---------- product sheet extras: offers, delivery, share, wishlist, recently viewed ---------- */
  function enhanceSheet(p) {
    const seen = store.get(SEEN).filter((x) => x !== p.id); store.set(SEEN, [p.id, ...seen]);
    const box = $('pv-extras'); if (!box) return;
    box.replaceChildren();
    const offers = el('ul', 'offers');
    [['🏷', 'Code ROAMWISE10: 10% off'], ['📦', 'Bulk: 10+ items 10%, 25+ 15%, 50+ 20% (automatic)'], ['⭐', 'Pro members & RoamWise partners: 10% when signed in'], ['🪙', 'Pay part with RoamWise Coins']]
      .forEach(([i, t]) => { const li = el('li'); li.append(el('span', '', i), document.createTextNode(' ' + t)); offers.append(li); });
    const del = el('p', 'muted small', '🚚 Printed for you in 3–5 days, delivered across India in about 5–8 days. Free delivery from ₹1,000.');
    const eta = /^book/i.test(p.type || '') ? null : arrivalWindow(new Date());
    if (eta) {
      const b = el('b', '', 'Order today, arrives ' + eta.label); del.replaceChildren(document.createTextNode('🚚 '), b, document.createTextNode('. Printed just for you, free delivery from ₹1,000.'));
      if (eta.festival) del.append(el('span', 'eta-fest', ' ' + eta.festival));
    }
    const acts = el('div', 'pv-mini');
    const w = store.get(WISH).includes(p.id);
    const wb = el('button', 'linkish', w ? '♥ Saved' : '♡ Save'); wb.type = 'button'; wb.addEventListener('click', () => { toggleWish(p.id); wb.textContent = store.get(WISH).includes(p.id) ? '♥ Saved' : '♡ Save'; });
    const sh = el('button', 'linkish', '↗ Share'); sh.type = 'button';
    sh.addEventListener('click', async () => {
      const url = location.origin + '/shop/?p=' + encodeURIComponent(p.id);
      try { if (navigator.share) await navigator.share({ title: p.full, url }); else { await navigator.clipboard.writeText(url); flash('Link copied'); } } catch (_) { /* dismissed */ }
    });
    const zb = el('button', 'linkish', '🔍 Zoom'); zb.type = 'button'; zb.addEventListener('click', () => zoom($('pv-img').src));
    acts.append(wb, sh, zb);
    box.append(offers, del, acts);
  }

  S.ready.then(() => {
    rails(); decorate(); deadlineStrip();
    /* Re-decorate after shop.js redraws or appends cards. The observer is paused while we add our own nodes
     * (promo cards), otherwise our change would trigger it again forever and freeze the page. */
    const grid = $('grid');
    if (grid) {
      let queued = false;
      const mo = new MutationObserver((muts) => {
        if (queued || !muts.some((m) => [...m.addedNodes].some((n) => n.nodeType === 1 && n.dataset && n.dataset.productId))) return;
        queued = true;
        requestAnimationFrame(() => { queued = false; mo.disconnect(); try { decorate(); } finally { mo.observe(grid, { childList: true }); } });
      });
      mo.observe(grid, { childList: true });
    }
    const img = $('pv-img'); if (img) { img.style.cursor = 'zoom-in'; img.addEventListener('click', () => zoom(img.src)); }
    const pv = $('pv');
    if (pv) new MutationObserver(() => { if (!pv.hidden) { const id = (window.RWShop.current || (() => null))(); const p = id && S.find(id); if (p) enhanceSheet(p); } }).observe(pv, { attributes: true, attributeFilter: ['hidden'] });
  });
})();
