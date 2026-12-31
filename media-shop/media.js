/* RoamWise Media shop (3 Dec 2026): Netflix-style rows of music, films and books in RoamWise colours.
 * Data: /music/releases.json (songs, Spotify art and links), /books/data.json (store links), and the live shop
 * catalogue (/shop/catalogue) for book prices: prices always come from the server. "Buy direct" puts the book in
 * the shared shop bag (localStorage rwShopBag) and opens checkout on /shop/. Text is set with textContent only. */
(function () {
  'use strict';
  const API = 'https://roamwise-api.founder-f53.workers.dev';
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const HTTPS = /^https:\/\/[^\s"'<>]+$/;
  const money = (p) => '₹' + Math.round(p / 100).toLocaleString('en-IN');
  const MOODS = [['pahadi', '🏔 Pahadi originals'], ['love', '💞 Love songs'], ['cosmic', '🌌 Cosmic & AI'], ['uplift', '☀️ Uplifting'], ['party', '⚡ Rave & party'], ['devotion', '🙏 Devotion']];
  const FILMS = [
    { id: 'lauh-mukut', kind: 'film', title: 'Lauh-Mukut · The Iron Crown of Kumaon', desc: 'A thief who spins dreams for coins must enter an iron crown that has put the whole kingdom to sleep. A Kumaoni fantasy film by Mohit Pandey, with a tutorial on how it was made. Sold separately from RoamWise plans.', art: '/media/destinations/almora.webp', href: '/media-shop/cinema/', cta: 'See the film', sub: 'Feature film' },
    { id: 'film-ghughu', kind: 'film', title: 'Ghughu · our short film', desc: 'An owl-masked guardian, Tara, Chhaya and Vikramdev in moonlit old Almora. The short film and the full director\'s cut are coming to stream; the film\'s merch is out now.', art: '/shop/img/film-drop.webp', href: '/shop/?col=film', cta: 'Shop the film merch' },
    { id: 'media-reel', kind: 'film', title: 'Media shop ad · music, books & films', desc: 'A 21-second tour of the media shop, scored with the RoamWise opening theme by Mohit Pandey. Models are AI-generated.', art: '/media-shop/ads/reel-media-cover.jpg', video: '/media-shop/ads/reel-media.mp4', href: '/media-shop/', cta: 'Explore the media shop' },
    { id: 'shop-reel', kind: 'film', title: 'Merch ad · worn in the hills', desc: 'Our designs on AI-generated models, set to Rave to Hell by Mohit Pandey.', art: '/shop/ads/reel-shop-cover.jpg', video: '/shop/ads/reel-shop.mp4', href: '/shop/', cta: 'Shop the merch' },
    { id: 'couple-reel', kind: 'film', title: 'Couple goals · matching sets', desc: 'His back, her back, one design. Music: RoamWise ambient theme by Mohit Pandey. Models are AI-generated.', art: '/shop/ads/reel-couple-cover.jpg', video: '/shop/ads/reel-couple.mp4', href: '/shop/?col=slogans', cta: 'Shop matching sets' },
    { id: 'pvp-reel', kind: 'film', title: 'Plains wale vs Pahadi', desc: 'Four beats, one winner. Music: Rave to Hell by Mohit Pandey.', art: '/shop/ads/reel-pahadi-vs-plains-cover.jpg', video: '/shop/ads/reel-pahadi-vs-plains.mp4', href: '/shop/?col=slogans', cta: 'Wear the pahadi side' },
    { id: 'film-reel', kind: 'film', title: 'Film drop · behind the merch', desc: 'Watch the 19-second film-drop reel, then wear the frames.', art: '/shop/media/film-drop-reel-cover.jpg', video: '/shop/media/film-drop-reel.mp4', href: '/shop/?col=film', cta: 'Shop the film drop' },
  ];
  let items = [], tab = 'all', q = '';

  async function load() {
    const [rel, books, cat, scr] = await Promise.all([
      fetch('/music/releases.json').then((r) => r.json()).catch(() => ({})),
      fetch('/books/data.json').then((r) => r.json()).catch(() => ({})),
      fetch(API + '/shop/catalogue').then((r) => r.json()).catch(() => ({ products: [] })),
      fetch(API + '/screen/catalogue').then((r) => r.json()).catch(() => ({ films: [] })),
    ]);
    /* Screening room (worker/handlers/screening.js): rent for 48 hours, or included with any RoamWise plan. */
    const screenings = (scr.films || []).filter((f) => f && f.id && f.title).map((f) => ({
      id: 'screen-' + f.id, kind: 'film', screening: true, filmId: f.id, ready: !!f.ready, title: f.title, art: f.poster || '/media/destinations/jageshwar.webp',
      desc: f.tagline + (f.ready ? '' : ' Coming soon.'), rentPaise: f.rentPaise, rentHours: f.rentHours, sub: f.ready ? 'Rent ₹' + Math.round(f.rentPaise / 100) + ' · free with a plan' : 'Coming soon',
    }));
    const songs = (Array.isArray(rel) ? rel : rel.releases || []).filter((s) => s && s.title && HTTPS.test(s.art || '')).map((s) => ({
      id: 'song-' + s.id, kind: 'music', title: s.title, moods: Array.isArray(s.moods) ? s.moods : [], art: s.art,
      spotify: HTTPS.test(s.spotify || '') ? s.spotify : '', yt: /^[\w-]{6,20}$/.test(s.id || '') ? 'https://www.youtube.com/watch?v=' + s.id : '', storeId: s.id,
      desc: 'By Mohit Pandey. Stream it free, or buy the download or a licence for your video or film.',
    }));
    const live = (cat.products || []).filter((p) => /^book-/.test(p.id));
    const bookList = (books.books || []).flatMap((b) => live.filter((p) => p.id === 'book-' + b.id || p.id.startsWith('book-' + b.id + '-')).map((p) => ({
      id: p.id, kind: 'book', title: p.name.split(' · ')[0], sub: p.type, desc: p.description, art: p.image, pricePaise: p.pricePaise,
      variant: (p.variants[0] || {}).id, links: b.links || {},
    })).concat(live.some((p) => p.id === 'book-' + b.id || p.id.startsWith('book-' + b.id + '-')) ? [] : [{ // store links only
      id: 'link-' + b.id, kind: 'book', title: b.title, sub: 'Book · on Amazon and Flipkart', desc: b.tagline || b.blurb || '', art: '/shop/img/book-cover-generic.webp', links: b.links || {},
    }]));
    items = [...screenings, ...FILMS, ...songs, ...bookList];
    hero(songs, bookList, screenings); render();
  }

  function hero(songs, books, screenings) {
    const yuga = books.find((b) => /yuga/i.test(b.id));
    const rave = songs.find((s) => /rave/i.test(s.title));
    const lauh = (screenings || []).find((f) => f.filmId === 'lauh-jaagar');
    const slides = [
      lauh && { eyebrow: lauh.ready ? 'Now streaming' : 'Coming soon · our first feature', title: lauh.title, text: lauh.desc, art: lauh.art, open: lauh },
      { eyebrow: 'New · reel maker', title: 'Your trip, our music', text: 'Turn your photos and clips into a reel with RoamWise music and visuals. Free, made on your phone.', art: '/shop/ads/reel-couple-cover.jpg', open: { kind: 'link', href: '/media-shop/reel/' } },
      { eyebrow: 'Now showing', title: 'Ghughu of old Almora', text: 'Our short film, its director\'s cut, and merch made from its frames.', art: FILMS[0].art, open: FILMS[0] },
      rave && { eyebrow: 'KumAIonyX Rave Series', title: rave.title, text: 'Himalayan cyber-pop. Stream it, or license it for your reel.', art: rave.art, open: rave },
      yuga && { eyebrow: 'Read the novel', title: 'Yuga: The Silicon Age', text: 'An ancient AI beneath Kasar Devi. Buy it here; we print and ship it to you.', art: yuga.art, open: yuga },
    ].filter(Boolean);
    const box = $('slides'), dots = $('dots'); box.replaceChildren(); dots.replaceChildren();
    slides.forEach((s, i) => {
      const sl = el('article', 'slide' + (i ? '' : ' on'));
      const bg = el('div', 'slide-bg'); bg.style.backgroundImage = 'url("' + s.art.replace(/"/g, '') + '")';
      const txt = el('div', 'slide-text');
      txt.append(el('p', 'eyebrow', s.eyebrow), el('h1', '', s.title), el('p', 'muted', s.text));
      const b = el('button', 'btn gold', s.open.kind === 'music' ? '▶ Play' : s.open.kind === 'book' ? 'Read more' : 'Watch & shop'); b.type = 'button';
      if (s.open.kind === 'link') { b.textContent = 'Make a reel'; b.addEventListener('click', () => { location.href = s.open.href; }); }
      else { if (s.open.screening) b.textContent = s.open.ready ? '▶ Watch' : 'Find out more'; b.addEventListener('click', () => open(s.open)); }
      txt.append(b);
      sl.append(bg, txt); box.append(sl);
      const d = el('button', '', ''); d.type = 'button'; d.setAttribute('role', 'tab'); d.setAttribute('aria-label', 'Slide ' + (i + 1)); d.setAttribute('aria-selected', String(!i));
      d.addEventListener('click', () => show(i)); dots.append(d);
    });
    let cur = 0, timer = null;
    function show(i) { cur = i; box.querySelectorAll('.slide').forEach((x, j) => x.classList.toggle('on', j === i)); dots.querySelectorAll('button').forEach((x, j) => x.setAttribute('aria-selected', String(j === i))); restart(); }
    function restart() { clearInterval(timer); if (!matchMedia('(prefers-reduced-motion: reduce)').matches) timer = setInterval(() => show((cur + 1) % slides.length), 6000); }
    restart();
  }

  function card(it) {
    const c = el('button', 'tile ' + it.kind); c.type = 'button'; c.setAttribute('aria-label', it.title);
    const im = el('img'); im.src = it.art; im.alt = ''; im.loading = 'lazy'; im.width = 240; im.height = it.kind === 'book' ? 360 : 240;
    const cap = el('span', 'tile-cap'); cap.append(el('b', '', it.title), el('small', '', it.kind === 'book' ? (it.pricePaise ? money(it.pricePaise) + ' · ' : '') + it.sub.replace('Book · ', '') : it.kind === 'film' ? (it.sub || 'Film') : (it.moods[0] || 'Single')));
    if (it.kind === 'music') c.append(el('span', 'play', '▶'));
    c.append(im, cap); c.addEventListener('click', () => open(it));
    return c;
  }
  function row(title, list) {
    if (!list.length) return null;
    const s = el('section', 'row'); const h = el('h2', '', title);
    const rail = el('div', 'rail'); list.forEach((it) => rail.append(card(it)));
    const prev = el('button', 'nav prev', '‹'), next = el('button', 'nav next', '›'); prev.type = next.type = 'button';
    prev.setAttribute('aria-label', 'Scroll ' + title + ' left'); next.setAttribute('aria-label', 'Scroll ' + title + ' right');
    prev.addEventListener('click', () => rail.scrollBy({ left: -rail.clientWidth * 0.9, behavior: 'smooth' }));
    next.addEventListener('click', () => rail.scrollBy({ left: rail.clientWidth * 0.9, behavior: 'smooth' }));
    s.append(h, prev, rail, next); return s;
  }
  function render() {
    const m = q.toLowerCase().trim();
    const vis = items.filter((it) => (tab === 'all' || it.kind === tab) && (!m || (it.title + ' ' + (it.desc || '') + ' ' + (it.moods || []).join(' ')).toLowerCase().includes(m)));
    const rows = $('rows'); rows.replaceChildren();
    const music = vis.filter((i) => i.kind === 'music');
    const parts = [
      row('🎬 Films & film drops', vis.filter((i) => i.kind === 'film')),
      row('🔥 New & trending music', music.slice(-10).reverse()),
      ...MOODS.map(([k, t]) => row(t, music.filter((s) => s.moods.includes(k)))),
      row('📚 Books by Mohit Pandey', vis.filter((i) => i.kind === 'book')),
      row('🎵 All songs', music),
    ].filter(Boolean);
    rows.append(...parts); $('m-empty').hidden = parts.length > 0;
  }

  function open(it) {
    $('mv-kind').textContent = it.kind === 'music' ? 'Music · Mohit Pandey' : it.kind === 'book' ? it.sub : 'Film';
    $('mv-title').textContent = it.title; $('mv-desc').textContent = it.desc || '';
    const art = $('mv-art'); art.replaceChildren(); const im = el('img'); im.src = it.art; im.alt = ''; art.append(im);
    const pl = $('mv-player'); pl.replaceChildren();
    const sp = it.spotify && /open\.spotify\.com\/(album|track)\/([A-Za-z0-9]+)/.exec(it.spotify);
    if (sp) { const f = el('iframe'); f.src = 'https://open.spotify.com/embed/' + sp[1] + '/' + sp[2] + '?theme=0'; f.title = 'Play ' + it.title + ' on Spotify'; f.loading = 'lazy'; f.allow = 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture'; f.height = '152'; pl.append(f); }
    if (it.video) { const v = el('video'); v.src = it.video; v.controls = true; v.playsInline = true; v.poster = it.art; pl.append(v); }
    $('mv-price').textContent = it.pricePaise ? money(it.pricePaise) : '';
    const act = $('mv-actions'); act.replaceChildren();
    const link = (text, href, cls) => { const a = el('a', 'btn ' + (cls || 'ghost'), text); a.href = href; if (/^https:/.test(href)) { a.target = '_blank'; a.rel = 'noopener'; } act.append(a); };
    if (it.kind === 'book') {
      if (it.pricePaise) { const b = el('button', 'btn gold', 'Buy direct · ' + money(it.pricePaise)); b.type = 'button'; b.addEventListener('click', () => addToBag(it)); act.append(b); }
      const L = it.links || {};
      if (HTTPS.test(L.amazon || '')) link(L.amazonSub ? 'Amazon · ' + L.amazonSub : 'Amazon', L.amazon);
      if (HTTPS.test(L.flipkart || '')) link('Flipkart', L.flipkart);
      $('mv-note').textContent = !it.pricePaise ? 'Available on Amazon and Flipkart.' : 'Buy direct: pay RoamWise by UPI, card or wallet; the book is printed on demand and shipped to you in India (usually 7–10 days).';
    } else if (it.kind === 'music') {
      if (it.spotify) link('Open in Spotify', it.spotify);
      if (it.yt) link('Watch on YouTube', it.yt);
      link('Download or license', '/music/store/?id=' + encodeURIComponent(it.storeId), 'gold');
      link('Full quality · members', '/media-shop/watch/?song=' + encodeURIComponent(it.storeId));
      link('Make a reel', '/media-shop/reel/');
      link('Wear it', '/shop/?q=' + encodeURIComponent(it.title.split(' ')[0]));
      $('mv-note').textContent = 'Licences for reels, films and ads are non-exclusive and cover one project.';
    } else if (it.screening) {
      if (it.ready) { link('▶ Watch with your plan', '/media-shop/watch/?film=' + encodeURIComponent(it.filmId), 'gold'); link('Rent for ' + it.rentHours + ' h · ' + money(it.rentPaise), '/music/store/?watch=' + encodeURIComponent(it.filmId)); }
      else link('See RoamWise plans', '/pricing.html', 'gold');
      $('mv-note').textContent = it.ready ? 'Included with any RoamWise plan. Rentals play for ' + it.rentHours + ' hours from payment.' : 'Coming soon. On release day: rent it for ' + it.rentHours + ' hours, or watch free with any RoamWise plan.';
    } else { link(it.cta, it.href, 'gold'); $('mv-note').textContent = ''; }
    const s = $('mv'); s.hidden = false; document.body.style.overflow = 'hidden';
  }
  function close() { const s = $('mv'); s.hidden = true; $('mv-player').replaceChildren(); document.body.style.overflow = ''; }
  document.addEventListener('click', (e) => { if (e.target.closest('[data-close]') || (e.target.id === 'mv')) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('mv').hidden) close(); });

  function addToBag(it) {
    let lines = [];
    try { lines = JSON.parse(localStorage.getItem('rwShopBag') || '[]'); if (!Array.isArray(lines)) lines = []; } catch (_) { lines = []; }
    const hit = lines.find((l) => l.id === it.id && l.variant === it.variant);
    if (hit) hit.qty = Math.min(10, hit.qty + 1); else lines.push({ id: it.id, variant: it.variant, qty: 1 });
    try { localStorage.setItem('rwShopBag', JSON.stringify(lines.slice(0, 20))); } catch (_) { /* private mode */ }
    location.href = '/shop/#bag';
  }
  function bagCount() {
    try { const n = JSON.parse(localStorage.getItem('rwShopBag') || '[]').reduce((s, l) => s + (l.qty || 0), 0); const b = $('bag-count'); b.textContent = String(n); b.hidden = !n; } catch (_) { /* ignore */ }
  }

  /* ads strip: image ads open their tab; the reel plays muted only while on screen, tap for sound */
  document.querySelectorAll('[data-go]').forEach((a) => a.addEventListener('click', (e) => {
    const b = document.querySelector('.tabs [data-tab="' + a.dataset.go + '"]'); if (!b) return;
    e.preventDefault(); b.click(); $('rows').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }));
  (function reel() {
    const v = $('ad-reel'), b = $('ad-sound'); if (!v) return;
    const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if ('IntersectionObserver' in window && !reduce) {
      new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { v.preload = 'auto'; v.play().catch(() => {}); } else v.pause(); }), { threshold: 0.4 }).observe(v);
    }
    if (b) b.addEventListener('click', () => { v.muted = !v.muted; if (!v.muted) v.play().catch(() => {}); b.setAttribute('aria-pressed', String(!v.muted)); b.textContent = v.muted ? '🔇 Tap for sound' : '🔊 Sound on'; });
  })();
  document.querySelectorAll('.tabs [data-tab]').forEach((b) => b.addEventListener('click', () => {
    tab = b.dataset.tab; document.querySelectorAll('.tabs [data-tab]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); render();
  }));
  let t; $('mq').addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { q = $('mq').value; render(); }, 150); });
  bagCount(); load();
})();
