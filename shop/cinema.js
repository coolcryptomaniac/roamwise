/* Cinematic shop layer (5 Dec 2026), on top of shop.js / shop-plus.js / personal.js:
 *  - Festival spotlight: the next big occasion (within 30 days) gets a full-width countdown banner with
 *    "make it personal" and "shop the drop" buttons; banners switch themselves on and off by date.
 *  - Season rail: winter layers (Nov-Feb), summer tees (Mar-Jun), festive picks (Jul-Oct), first on the page.
 *  - Top 10 rail with big outlined numbers (the most-bought and most-clicked designs).
 *  - Reels: a full-screen vertical feed (swipe up for the next look), worn photos first.
 * Everything is drawn with textContent; images only from the catalogue (already checked by shop.js). */
(function () {
  'use strict';
  const S = window.RWShop;
  if (!S || !S.ready) return;
  const $ = (id) => document.getElementById(id);
  const el = (t, c, txt) => { const e = document.createElement(t); if (c) e.className = c; if (txt != null) e.textContent = txt; return e; };
  const DAY = 86400000;
  /* [ISO date (IST), emoji, title, line, personal occasion, search for the drop] — dates from public 2027 calendars */
  const EVENTS = [
    ['2026-12-25', '🎄', 'Christmas', 'Matching elf tees for the whole family', 'christmas', 'hoodie'],
    ['2027-01-01', '🎆', 'New Year 2027', 'Hello 2027: squad tees for the countdown', 'newyear', ''],
    ['2027-01-14', '🐦', 'Ghughutiya · Uttarayani', 'Kale kauva kale: family tees for Makar Sankranti', 'ghughutiya', 'kauva'],
    ['2027-02-14', '❤️', "Valentine's Day", 'King & Queen couple sets with your photo', 'couple', ''],
    ['2027-03-10', '🌙', 'Eid', 'Eid Mubarak: family sets and gift mugs', 'eid', 'mug'],
    ['2027-03-22', '🎨', 'Holi', 'Holi hai! White tees made for colour', 'holi', ''],
    ['2027-05-09', '🌸', "Mother's Day", 'Her photo, your words, on a mug she will use every day', 'family', 'mug'],
    ['2027-06-20', '👔', "Father's Day", 'Papa tees and mugs with your photo', 'family', ''],
    ['2027-08-01', '🤝', 'Friendship Day', 'Best-friend sets: one for you, one for them', 'friendship', ''],
    ['2027-08-17', '🧵', 'Raksha Bandhan', 'Bhai–Behen tees and gift mugs', 'rakhi', ''],
    ['2027-10-29', '🪔', 'Diwali', 'Matching family tees for the photos', 'diwali', ''],
    ['2027-12-25', '🎄', 'Christmas', 'Matching elf tees for the whole family', 'christmas', 'hoodie'],
  ];
  const todayIst = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
  const daysTo = (iso) => Math.round((Date.parse(iso) - Date.parse(todayIst())) / DAY);
  function nextEvents() { return EVENTS.map((e) => [daysTo(e[0]), e]).filter(([d]) => d >= 0 && d <= 30).sort((a, b) => a[0] - b[0]).slice(0, 2); }
  function season(month) { // 0-11
    if (month >= 10 || month <= 1) return ['🧥 Winter layers', 'Hoodies, sweatshirts and varsity jackets for the cold', (p) => /hoodie|sweatshirt|varsity|full-sleeve|beanie|stole/i.test(p.type)];
    if (month <= 5) return ['☀️ Summer tees', 'Light tees, crop tops and caps for the heat', (p) => /tee|crop|tank|cap|polo/i.test(p.type) && !/full-sleeve/i.test(p.type)];
    return ['🎁 Festive picks', 'Tees, mugs and gifts for the festive months', (p) => /tee|mug|cushion|notebook|bottle/i.test(p.type)];
  }

  /* ---------- festival spotlight ---------- */
  function spotlight() {
    const list = nextEvents().slice(0, 1); if (!list.length) return null; // one, the next: the page was too busy with two
    const box = el('section', 'spot'); box.setAttribute('aria-label', 'Coming up');
    list.forEach(([d, e], i) => {
      const s = el('article', 'spot-card' + (i ? ' small' : ''));
      const t = el('div', 'spot-text');
      t.append(el('span', 'spot-when', d === 0 ? 'Today!' : d === 1 ? 'Tomorrow' : 'In ' + d + ' days'), el('h2', '', e[1] + ' ' + e[2]), el('p', '', e[3]));
      const acts = el('div', 'spot-acts');
      const mk = el('button', 'btn gold', '✨ Make it personal'); mk.type = 'button'; mk.dataset.pz = e[4]; acts.append(mk);
      if (e[5]) { const a = el('a', 'btn ghost', 'Shop the drop'); a.href = '/shop/?q=' + encodeURIComponent(e[5]); acts.append(a); }
      if (d > 7) acts.append(el('small', 'muted', 'Order by ' + new Date(Date.parse(e[0]) - 8 * DAY).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) + ' to have it in time'));
      else acts.append(el('small', 'muted', 'Made to order: may arrive after the day. A gift that lasts all year anyway.'));
      t.append(acts); s.append(t, el('span', 'spot-emoji', e[1])); box.append(s);
    });
    return box;
  }

  /* ---------- rails: season + Top 10 ---------- */
  const oneEach = (list) => { const seen = new Set(); return list.filter((p) => !seen.has(p.title) && seen.add(p.title)); };
  function poster(p, n) {
    const b = el('button', 'poster' + (n ? ' top' : '')); b.type = 'button'; b.setAttribute('aria-label', (n ? 'Number ' + n + ': ' : '') + p.full + ', ' + S.money(p.pricePaise));
    if (n) b.append(el('span', 'top-n', String(n)));
    const fig = el('span', 'poster-img'); const im = el('img'); im.src = (p.gallery && p.gallery[0]) || p.image; im.alt = ''; im.loading = 'lazy'; im.width = 220; im.height = 330; fig.append(im);
    const cap = el('span', 'poster-cap'); cap.append(el('b', '', p.title), el('small', '', p.type + ' · ' + S.money(p.pricePaise)));
    fig.append(cap); b.append(fig); b.addEventListener('click', () => S.openProduct(p.id)); return b;
  }
  function cineRail(id, title, sub, list, numbered) {
    if (list.length < 3) return null;
    const s = el('section', 'shelf cine-rail'); s.id = id;
    const head = el('div', 'shelf-head'); head.append(el('h2', '', title)); if (sub) head.append(el('span', 'muted', sub));
    const r = el('div', 'cine-track'); list.forEach((p, i) => r.append(poster(p, numbered ? i + 1 : 0)));
    const prev = el('button', 'rail-nav prev', '‹'), next = el('button', 'rail-nav next', '›'); prev.type = next.type = 'button';
    prev.setAttribute('aria-label', 'Scroll left'); next.setAttribute('aria-label', 'Scroll right');
    prev.addEventListener('click', () => r.scrollBy({ left: -r.clientWidth * 0.85, behavior: 'smooth' }));
    next.addEventListener('click', () => r.scrollBy({ left: r.clientWidth * 0.85, behavior: 'smooth' }));
    s.append(head, prev, r, next); return s;
  }

  /* ---------- Reels: vertical full-screen feed ---------- */
  let reels;
  function openReels(startId) {
    const all = oneEach(S.products().filter((p) => p.image)).sort((a, b) => (b.gallery.length - a.gallery.length) || ((a.pop < 0 ? 999 : a.pop) - (b.pop < 0 ? 999 : b.pop))).slice(0, 60);
    if (!all.length) return;
    if (reels) reels.remove();
    reels = el('div', 'reels'); reels.setAttribute('role', 'dialog'); reels.setAttribute('aria-modal', 'true'); reels.setAttribute('aria-label', 'Reels');
    const x = el('button', 'reels-x', '✕'); x.type = 'button'; x.setAttribute('aria-label', 'Close reels'); x.addEventListener('click', closeReels);
    const feed = el('div', 'reels-feed');
    all.forEach((p, i) => {
      const s = el('section', 'reel'); s.dataset.id = p.id;
      const im = el('img'); im.alt = p.full; im.loading = i < 2 ? 'eager' : 'lazy'; im.src = p.gallery[0] || p.image; s.append(im);
      if (p.gallery[0]) { const sm = el('img', 'reel-inset'); sm.src = p.image; sm.alt = ''; sm.loading = 'lazy'; s.append(sm); }
      const ov = el('div', 'reel-ov');
      ov.append(el('span', 'reel-kind', p.type), el('h3', '', p.title), el('b', 'reel-price', S.money(p.pricePaise)));
      const acts = el('div', 'reel-acts');
      const view = el('button', 'btn gold', 'Shop this look'); view.type = 'button'; view.addEventListener('click', () => { closeReels(); S.openProduct(p.id); });
      const pz = el('button', 'btn ghost', '✨ Personalise'); pz.type = 'button'; pz.dataset.pz = 'custom'; pz.addEventListener('click', closeReels);
      acts.append(view, pz); ov.append(acts); s.append(ov); feed.append(s);
    });
    const hint = el('span', 'reels-hint', 'Swipe up ↑'); reels.append(feed, x, hint);
    document.body.append(reels); document.body.style.overflow = 'hidden';
    if (startId) { const t = feed.querySelector('[data-id="' + CSS.escape(startId) + '"]'); if (t) t.scrollIntoView(); }
    feed.addEventListener('scroll', () => { hint.hidden = true; }, { once: true });
    x.focus();
  }
  function closeReels() { if (reels) { reels.remove(); reels = null; } document.body.style.overflow = ''; }
  document.addEventListener('keydown', (e) => {
    if (!reels) return;
    const f = reels.querySelector('.reels-feed');
    if (e.key === 'Escape') closeReels();
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); f.scrollBy({ top: (e.key === 'ArrowDown' ? 1 : -1) * f.clientHeight, behavior: 'smooth' }); }
  });

  S.ready.then(() => {
    const anchor = $('popular-shelf') || document.querySelector('.make'); if (!anchor) return;
    const all = S.products();
    const [st, ss, fn] = season(new Date(Date.now() + 5.5 * 3600 * 1000).getUTCMonth());
    const top = all.filter((p) => p.pop >= 0).sort((a, b) => a.pop - b.pop);
    const top10 = oneEach(top.length >= 5 ? top : all.filter((p) => p.tier === 'hot' || p.tier === 'premium').concat(all)).slice(0, 10);
    const sp = spotlight(), perks = document.querySelector('.perks');
    if (sp) (perks || anchor).before(sp);
    const blocks = [cineRail('rail-season', st, ss, oneEach(all.filter(fn)).slice(0, 18)), cineRail('rail-top10', '🏆 Top 10 in the hills this week', 'What people are buying and loving', top10, true)].filter(Boolean);
    anchor.before(...blocks);
    const fab = el('button', 'reels-fab', '▶ Reels'); fab.type = 'button'; fab.setAttribute('aria-label', 'Watch looks as reels'); fab.addEventListener('click', () => openReels());
    document.body.append(fab);
    if (/[?&]reels=1/.test(location.search)) openReels();
  });
  window.RWCinema = { openReels, events: EVENTS, nextEvents };
})();
