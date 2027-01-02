/* RoamWise shop storefront (30 Nov 2026): one catalogue from the Worker (/shop/catalogue: server prices, only
 * sellable items), a featured carousel, category and collection chips, search and sort, a product sheet with
 * sizes, and a bag kept on this device. checkout.js turns the bag into a Cashfree / UPI / wallet order.
 * Server text is set with textContent; images only from RoamWise hosts. When the Worker cannot be reached the
 * static ready-to-buy catalogue (catalog.js) is shown and orders go to WhatsApp. */
(function () {
  'use strict';
  const API = String(window.RW_SHOP_API || 'https://roamwise-api.founder-f53.workers.dev').replace(/\/$/, '');
  const $ = (id) => document.getElementById(id);
  const ID = /^[a-z0-9-]{1,80}$/;
  if (/[?&](cat|col|q|price)=[^&]/.test(location.search) && document.body) document.body.classList.add('rw-focus'); // shared filter link: no banner flash while the catalogue loads
  const IMG = /^(https:\/\/(roamwise\.co\.in|www\.roamwise\.co\.in)\/shop\/img\/[a-z0-9-]+\.(jpg|jpeg|png|webp)|https:\/\/[a-z0-9.-]+\/media\/r2\/shop\/designs\/[a-z0-9-]{2,80}\/[a-z0-9-]+\.(jpg|png)(\?v=[a-z0-9]{1,20})?|\/shop\/img\/[a-z0-9-]+\.(jpg|jpeg|png|webp))$/;
  const MAX_LINES = 20; // bulk orders (server allows 20 lines)
  /* A one-range page (campus/campus.js, 31 Dec 2026) sets RW_SHOP_ONLY = { shelf(product), unit(product, count), group(product) }: the grid, search and
   * chips show only products with a shelf and prices are SHOWN at its code price. find() still knows the whole catalogue, so a bag
   * filled in the main shop is never emptied. Prices charged always come from the Worker. */
  const ONLY = window.RW_SHOP_ONLY || null;
  let every = [];
  const groupIn = (lines) => lines.reduce((n, l) => { const p = find(l.id); return n + (p && ONLY && ONLY.group && ONLY.group(p) ? l.qty : 0); }, 0);
  const unit = (p, n) => (ONLY && ONLY.unit && !/^personal$/.test(p.collection) ? ONLY.unit(p, n || 1) : p.pricePaise);
  const priceInto = (el, p) => { el.textContent = money(unit(p)); if (unit(p) < p.pricePaise) { const d = document.createElement('del'); d.textContent = money(p.pricePaise); el.append(' ', d); } };
  const money = (p) => '₹' + Math.round(p / 100).toLocaleString('en-IN');
  const CATS = [['all', '✦', 'All'], ['tees', '👕', 'T-shirts'], ['hoodies', '🧥', 'Hoodies & jackets'], ['bottoms', '👖', 'Joggers & shorts'], ['women', '👗', 'Women'], ['kids', '🧒', 'Kids'], ['scarves', '🧣', 'Scarves & bandanas'], ['caps', '🧢', 'Caps & beanies'], ['mugs', '☕', 'Mugs & bottles'], ['cases', '📱', 'Phone cases'], ['posters', '🖼', 'Posters'], ['bags', '👜', 'Bags'], ['home', '🏠', 'Home & stationery'], ['pets', '🐾', 'Pets'], ['books', '📚', 'Books'], ['more', '🎁', 'Accessories']];
  const COLS = { rave: '⚡ Rave Series', songs: '🎧 KumAIonyX songs', kumaon: '🏔 Kumaon', modern: 'Modern', travel: '🧭 Travel India', trend: 'Trending', drops: 'New drops', film: '🎬 Film', slogans: '😂 Pahadi slogans', wedding: '💍 Wedding & honeymoon', campus: '🎓 Campus drop', picks: '🔥 Fest picks' };
  const catOf = (t) => (/^book/i.test(t) ? 'books' : /kids|girls'|romper/i.test(t) ? 'kids' : /joggers|sweatpants|shorts/i.test(t) ? 'bottoms' : /dog|pet /i.test(t) ? 'pets' : /cushion|canvas|notebook/i.test(t) ? 'home' : /bottle|tumbler/i.test(t) ? 'mugs' : /women|crop top|crop tank|baby tee/i.test(t) ? 'women' : /scarf|stole|bandana/i.test(t) ? 'scarves' : /bucket hat|beanie/i.test(t) ? 'caps' : /tee|t-shirt/i.test(t) ? 'tees' : /hoodie|sweatshirt|jacket/i.test(t) ? 'hoodies' : /mug/i.test(t) ? 'mugs' : /phone/i.test(t) ? 'cases' : /\bcap\b/i.test(t) ? 'caps' : /poster/i.test(t) ? 'posters' : /tote|bag/i.test(t) ? 'bags' : 'more');
  const state = { products: [], open: false, cat: 'all', col: 'all', price: 'all', q: '', sort: 'pop', popular: [], heroOrders: [], shown: 0 };
  /* Price bands in rupees [key, label, min, max]; a band only shows when something in the current view falls in it. */
  const PRICES = (ONLY && ONLY.bands) || [['u600', 'Under ₹600', 0, 599], ['600', '₹600–999', 600, 999], ['1000', '₹1,000–1,499', 1000, 1499], ['1500', '₹1,500+', 1500, 1e9]];
  const inBand = (p, k) => { if (k === 'all') return true; const b = PRICES.find(([x]) => x === k); const r = unit(p) / 100; return !!b && r >= b[2] && r <= b[3]; };
  const PAGE = (ONLY && ONLY.first) || 48; // cards drawn at a time; "Show more" adds the next page (1,000+ items stay fast on phones)
  /* Filters live in the address bar (?cat=&col=&q=&sort=), so a filtered view can be shared and Back works. */
  function syncUrl() {
    try {
      const u = new URL(location.href);
      for (const [k, v, d] of [['cat', state.cat, 'all'], ['col', state.col, 'all'], ['price', state.price, 'all'], ['q', state.q.trim(), ''], ['sort', state.sort, 'pop']]) {
        if (v && v !== d) u.searchParams.set(k, v); else u.searchParams.delete(k);
      }
      history.replaceState(null, '', u.pathname + (u.search || '') + u.hash);
    } catch (_) { /* old browsers: filters still work, just not in the URL */ }
  }

  function norm(p, i, rank) {
    const type = String(p.type || '');
    const full = String(p.name || '');
    return {
      id: p.id, full, title: full.includes(' · ') ? full.slice(0, full.lastIndexOf(' · ')) : full, type, cat: catOf(type) === 'more' ? catOf(type + ' ' + full) : catOf(type), collection: String(p.collection || ''),
      pricePaise: Number(p.pricePaise) || 0, image: String(p.image || ''), description: String(p.description || ''),
      variants: Array.isArray(p.variants) ? p.variants.filter((v) => v && ID.test(v.id || '')).map((v) => ({ id: v.id, label: String(v.label || v.id) })) : [],
      maxQty: Math.max(1, Math.min(50, Number(p.maxQty) || 1)), gallery: (Array.isArray(p.gallery) ? p.gallery : []).filter((u) => IMG.test(u)).slice(0, 6), order: i, pop: rank.indexOf(p.id), auto: !!p.auto, tier: ['premium', 'hot'].includes(p.tier) ? p.tier : 'standard',
    };
  }
  function fromStatic() {
    return (window.RWShopCatalog || []).map((p, i) => norm({ id: p.id, name: p.name, type: p.type, image: p.image, description: p.description,
      pricePaise: Number(String(p.price || '').replace(/[^\d]/g, '')) * 100, variants: [{ id: 'standard', label: 'Standard' }], maxQty: 5, collection: p.category }, i, []));
  }
  const catalogueController = typeof AbortController === 'function' ? new AbortController() : null;
  let catalogueTimer;
  const catalogueRequest = fetch(API + '/shop/catalogue', catalogueController ? { signal: catalogueController.signal } : {}).then((r) => (r.ok ? r.json() : Promise.reject(new Error('catalogue ' + r.status))));
  const catalogueDeadline = new Promise((_, reject) => { catalogueTimer = setTimeout(() => { if (catalogueController) catalogueController.abort(); reject(new Error('catalogue timeout')); }, 8000); });
  const ready = Promise.race([catalogueRequest, catalogueDeadline]).then((d) => {
    state.popular = (Array.isArray(d.popular) ? d.popular : []).filter((x) => ID.test(x));
    state.heroOrders = (Array.isArray(d.heroOrders) ? d.heroOrders : []).filter((x) => typeof x === 'string' && ID.test(x)).slice(0, 300);
    state.products = (d.products || []).filter((p) => p && ID.test(p.id || '') && IMG.test(p.image || '') && Number(p.pricePaise) > 0).map((p, i) => norm(p, i, state.popular));
    every = state.products; if (ONLY) state.products = every.map((p) => { const k = ONLY.shelf(p); return k ? { ...p, collection: k } : null; }).filter(Boolean).sort((a, b) => (ONLY.rank ? ONLY.rank(a) - ONLY.rank(b) : 0) || a.order - b.order);
    state.open = !!d.checkoutOpen && state.products.length > 0;
    if (!state.products.length) throw new Error('empty catalogue');
  }).catch(() => { every = fromStatic(); state.products = ONLY ? [] : every; state.open = false; }).finally(() => clearTimeout(catalogueTimer));

  /* ---------- bag (this device only) ---------- */
  const bag = {
    get() { try { const b = JSON.parse(localStorage.getItem('rwShopBag') || '[]'); return Array.isArray(b) ? b.filter((l) => l && ID.test(l.id || '') && ID.test(l.variant || '') && l.qty > 0).slice(0, MAX_LINES) : []; } catch (_) { return []; } },
    set(lines) { try { localStorage.setItem('rwShopBag', JSON.stringify(lines.slice(0, MAX_LINES))); } catch (_) { /* private mode */ } window.dispatchEvent(new Event('rw-bag')); },
    add(id, variant, qty) {
      const p = find(id); if (!p) return 'This item is not available.';
      const lines = bag.get(), hit = lines.find((l) => l.id === id && l.variant === variant);
      if (hit) hit.qty = Math.min(p.maxQty, hit.qty + qty);
      else { if (lines.length >= MAX_LINES) return 'Your bag holds 20 different items. Check out first, then shop more.'; lines.push({ id, variant, qty: Math.min(p.maxQty, qty) }); }
      bag.set(lines); return '';
    },
    remove(i) { const l = bag.get(); l.splice(i, 1); bag.set(l); },
    clear() { bag.set([]); },
  };
  /* personalised one-offs (personal.js): kept on this device, never in the public grid */
  const PZ = /^auto-\d{8}-pz-[a-z2-9]{10}$/;
  const personal = (() => { try { const a = JSON.parse(localStorage.getItem('rwShopPersonal') || '[]'); return Array.isArray(a) ? a.filter((p) => p && PZ.test(p.id || '')).slice(-40) : []; } catch (_) { return []; } })();
  const SWATCH = { Black: '#111', 'Navy Blue': '#1f2a4d', Maroon: '#6b1a2a', 'Bottle Green': '#1e4d36', 'Petrol Blue': '#1d4e5f', Purple: '#5b2a86', Charcoal: '#3a3a40',
    'Royal Blue': '#2a4fb8', Red: '#c4262e', White: '#fafafa', 'Off White': '#f1ece0', Lavender: '#c9b8e8', 'Baby Pink': '#f6c8d4', 'Grey Melange': '#b9b9bd', 'Baby Blue': '#b9d8f2', Mint: '#bfeedd', Yellow: '#f4d03f', Beige: '#e5d3b3', Pink: '#f19bb8' };
  /* Colour preview (5 Dec 2026): the product photo is of the black garment; for another colour the dark garment pixels
   * are re-coloured on a canvas (the folds keep their shading, the print stays as it is). Media sends CORS *. */
  const tinted = new Map();
  function tint(src, hex) {
    const key = src + '|' + hex; if (tinted.has(key)) return tinted.get(key);
    const job = new Promise((ok) => {
      const im = new Image(); im.crossOrigin = 'anonymous';
      im.onload = () => {
        try {
          const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
          const x = c.getContext('2d'); x.drawImage(im, 0, 0);
          const px = x.getImageData(0, 0, c.width, c.height), a = px.data;
          const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
          for (let i = 0; i < a.length; i += 4) {
            const L = (a[i] * 0.3 + a[i + 1] * 0.59 + a[i + 2] * 0.11) / 255, sat = Math.max(a[i], a[i + 1], a[i + 2]) - Math.min(a[i], a[i + 1], a[i + 2]);
            if (L > 0.3 || sat > 40) continue; // only the near-black, colourless garment; art and background stay
            const k = 0.78 + L * 1.9, m = Math.min(1, (0.3 - L) / 0.07);
            a[i] = a[i] * (1 - m) + Math.min(255, r * k) * m; a[i + 1] = a[i + 1] * (1 - m) + Math.min(255, g * k) * m; a[i + 2] = a[i + 2] * (1 - m) + Math.min(255, b * k) * m;
          }
          x.putImageData(px, 0, 0); ok(c.toDataURL('image/jpeg', 0.88));
        } catch (_) { ok(src); }
      };
      im.onerror = () => ok(src); im.src = src;
    });
    tinted.set(key, job); return job;
  }
  let colourRequest = 0;
  function showColour(p, c) {
    const request = ++colourRequest;
    const hex = SWATCH[c];
    if (!hex || c === 'Black') { $('pv-img').src = p.image; return; }
    tint(p.image, hex).then((u) => { if (request === colourRequest && cur && cur.id === p.id) $('pv-img').src = u; });
  }
  const find = (id) => every.find((p) => p.id === id) || (PZ.test(String(id)) ? (() => { const r = personal.find((p) => p.id === id); return r ? norm(r, 0, []) : undefined; })() : undefined);
  function addPersonal(p) {
    if (!p || !PZ.test(p.id || '')) return;
    personal.push({ id: p.id, name: p.name, type: p.type, image: p.image, pricePaise: p.pricePaise, maxQty: p.maxQty, description: p.description, collection: 'personal', variants: p.variants });
    try { localStorage.setItem('rwShopPersonal', JSON.stringify(personal.slice(-40))); } catch (_) { /* private mode: this visit only */ }
  }

  function count(id) { // anonymous "popular now" signal, one per product per page view
    if (!ID.test(id) || count.sent.has(id)) return; count.sent.add(id);
    const body = JSON.stringify({ id });
    try { if (navigator.sendBeacon && navigator.sendBeacon(API + '/shop/click', body)) return; } catch (_) { /* fall through */ }
    fetch(API + '/shop/click', { method: 'POST', body, keepalive: true }).catch(() => {});
  }
  count.sent = new Set();

  /* ---------- cards ---------- */
  function card(p) {
    const c = document.createElement('article'); c.className = 'card'; c.dataset.productId = p.id;
    const ph = document.createElement('button'); ph.type = 'button'; ph.className = 'ph'; ph.setAttribute('aria-label', 'View ' + p.full);
    const img = document.createElement('img'); img.src = p.image; img.alt = p.full; img.loading = 'lazy'; img.width = 400; img.height = 500;
    ph.append(img);
    if (p.gallery[0]) { // worn photo on hover (desktop)
      ph.addEventListener('mouseenter', () => { img.src = p.gallery[0]; }); ph.addEventListener('mouseleave', () => { img.src = p.image; });
    }
    if (ONLY && unit(p) < p.pricePaise) { const b = document.createElement('span'); b.className = 'badge'; b.textContent = Math.floor((1 - unit(p) / p.pricePaise) * 100) + '% off'; ph.append(b); }
    else if (p.pop >= 0 && p.pop < 4) { const b = document.createElement('span'); b.className = 'badge'; b.textContent = p.pop === 0 ? 'Most loved' : 'Trending'; ph.append(b); }
    else if (p.tier === 'hot') { const b = document.createElement('span'); b.className = 'badge'; b.textContent = 'Bestseller'; ph.append(b); }
    else if (p.tier === 'premium') { const b = document.createElement('span'); b.className = 'badge premium'; b.textContent = '✦ Premium'; ph.append(b); }
    else if (!ONLY && p.auto && p.order < 12) { const b = document.createElement('span'); b.className = 'badge new'; b.textContent = 'New'; ph.append(b); }
    ph.addEventListener('click', () => openProduct(p.id));
    const info = document.createElement('div'); info.className = 'info';
    const kind = document.createElement('span'); kind.className = 'kind'; kind.textContent = p.type;
    const h = document.createElement('h3'); h.textContent = p.title;
    const row = document.createElement('div'); row.className = 'row';
    const pr = document.createElement('span'); pr.className = 'price'; priceInto(pr, p);
    const q = document.createElement('button'); q.type = 'button'; q.className = 'quick'; q.dataset.buy = p.id; q.textContent = 'Buy';
    q.setAttribute('aria-label', 'Buy ' + p.full + ' for ' + money(unit(p)));
    q.addEventListener('click', () => { if (p.variants.length > 1) openProduct(p.id); else buyNow(p.id, (p.variants[0] || {}).id, 1); });
    row.append(pr, q); info.append(kind, h, row); c.append(ph, info);
    return c;
  }
  /* Search (5 Dec 2026): every word must match (so "black hoodie" works), with Hindi / Kumaoni / common
     spellings mapped to the words our titles use. */
  const SYN = { 'बुरांश': 'buransh', 'बुरांस': 'buransh', burans: 'buransh', rhododendron: 'buransh', 'घुघुती': 'ghughuti', ghughutiya: 'ghughuti', 'घुघू': 'ghughu', ghugu: 'ghughu', owl: 'ghughu',
    'काफल': 'kafal', kaafal: 'kafal', 'बेड़ु': 'bedu', 'नंदा': 'nanda', 'गोलू': 'golu', 'कौवा': 'kauva', kauwa: 'kauva', crow: 'kauva', 'भट्ट': 'bhatt', 'सिंगोड़ी': 'singori', singodi: 'singori',
    'पहाड़ी': 'pahadi', pahari: 'pahadi', 'पहाड़': 'pahad', 'कुमाऊं': 'kumaon', kumaoni: 'kumaon', kumaun: 'kumaon', 'अल्मोड़ा': 'almora',
    tshirt: 'tee', 'tshirts': 'tee', 't-shirt': 'tee', 't-shirts': 'tee', shirt: 'tee', tees: 'tee', 'टी-शर्ट': 'tee', pants: 'bottoms', trackpants: 'bottoms', lower: 'bottoms', lowers: 'bottoms', pyjama: 'bottoms', bottomwear: 'bottoms', hoody: 'hoodie', hoodies: 'hoodie', sweater: 'sweatshirt', jacket: 'hoodie', jackets: 'hoodie', zipper: 'hoodie',
    'टोपी': 'cap', topi: 'cap', caps: 'cap', hat: 'cap', beanies: 'beanie', mugs: 'mug', cup: 'mug', bottle: 'bottle', bag: 'tote', bags: 'tote', cover: 'phone', case: 'phone', kid: 'kids', child: 'kids', baby: 'kids',
    women: 'women', ladies: 'women', girl: 'women', girls: 'women', funny: 'slogan', quote: 'slogan', quotes: 'slogan', winter: 'hoodie', gift: 'mug', monkey: 'bandar', snow: 'thand', cold: 'thand',
    sankranti: 'ghughuti', 'संक्रांति': 'ghughuti', uttarayan: 'ghughuti', 'घुघुतिया': 'ghughuti' };
  /* 24 Dec 2026: two-word spellings ("sweat shirt", "track pants") first; jacket now finds hoodies (varsity is not stocked yet). */
  const SP = window.RWSpell;
  const words = (q) => (SP ? SP.normalise(q) : q.toLowerCase()).split(/[\s,]+/).filter(Boolean).map((w) => SYN[w] || w.replace(/s$/, (m, i) => (w.length > 3 ? '' : m)));
  function hay(p) { return p._hay || (p._hay = (p.full + ' ' + p.title + ' ' + p.type + ' ' + p.cat + ' ' + p.description + ' ' + p.collection + ' ' + (COLS[p.collection] || '')).toLowerCase()); }
  function matches(p, q) { const h = hay(p); return words(q).every((w) => h.includes(w)); }
  /* "Showing results for" (24 Dec 2026): when a search matches nothing, try the closest catalogue words (one or two typos). */
  let vocab = null;
  function correct(q) {
    if (!SP || !q || !q.trim()) return null;
    const ws = words(q); if (!ws.length) return null;
    if (!vocab) vocab = SP.vocabulary(state.products.map((p) => p.title + ' ' + p.type));
    const has = (w) => state.products.some((p) => hay(p).includes(w));
    if (ws.every(has) && state.products.some((p) => ws.every((w) => hay(p).includes(w)))) return null;
    const out = SP.correct(ws, vocab, has);
    return out ? out.join(' ') : null;
  }
  function scopeName() {
    const cat = CATS.find(([k]) => k === state.cat), pr = PRICES.find(([k]) => k === state.price);
    if (state.cat !== 'all' && cat) return cat[2];
    if (state.col !== 'all' && COLS[state.col]) return COLS[state.col].replace(/^[^\p{L}\p{N}]+\s/u, '');
    return pr ? pr[1] : 'this filter';
  }
  function visible() {
    let q = state.q.toLowerCase().trim();
    const keep = (p, qq) => (state.cat === 'all' || p.cat === state.cat) && (state.col === 'all' || p.collection === state.col) && inBand(p, state.price) && (!qq || matches(p, qq));
    let list = state.products.filter((p) => keep(p, q));
    state.fixed = null;
    if (q && !list.length) { const fx = correct(q); if (fx) { const alt = state.products.filter((p) => keep(p, fx)); if (alt.length) { list = alt; state.fixed = fx; q = fx; } } }
    /* Search the whole shop (31 Dec 2026): a search typed while a chip is on (e.g. "hoodie" inside Joggers & shorts)
       used to show "Nothing matches" even though hundreds of items match. Like Amazon/Flipkart, fall back to every
       category and say so in the heading; the chip is kept, so clearing the search returns to it. */
    state.widened = null;
    if (q && !list.length && (state.cat !== 'all' || state.col !== 'all' || state.price !== 'all')) {
      const wide = (qq) => state.products.filter((p) => matches(p, qq));
      let alt = wide(q), fx = null;
      if (!alt.length) { fx = correct(q); if (fx) alt = wide(fx); }
      if (alt.length) { list = alt; state.widened = scopeName(); if (fx) { state.fixed = fx; q = fx; } }
    }
    const pop = (p) => (p.pop < 0 ? 999 : p.pop);
    if (state.sort === 'low') list = list.sort((a, b) => a.pricePaise - b.pricePaise);
    else if (state.sort === 'high') list = list.sort((a, b) => b.pricePaise - a.pricePaise);
    else if (state.sort === 'new') list = list.sort((a, b) => (b.auto - a.auto) || a.order - b.order);
    else if (state.sort === 'best') list = list.sort((a, b) => ((b.tier === 'hot') - (a.tier === 'hot')) || pop(a) - pop(b) || a.order - b.order);
    else if (state.sort === 'premium') list = list.sort((a, b) => ((b.tier !== 'standard') - (a.tier !== 'standard')) || a.order - b.order);
    else if (state.sort === 'az') list = list.sort((a, b) => a.title.localeCompare(b.title) || a.pricePaise - b.pricePaise);
    else if (!ONLY) list = list.sort((a, b) => pop(a) - pop(b) || a.order - b.order);
    return list;
  }
  function render(more) {
    const grid = $('grid'), list = visible();
    state.shown = more ? Math.min(list.length, state.shown + PAGE) : Math.min(list.length, PAGE);
    if (more) grid.append(...list.slice(grid.querySelectorAll('.card[data-product-id]').length, state.shown).map(card)); // promo cards are not products
    else grid.replaceChildren(...list.slice(0, state.shown).map(card));
    $('empty').hidden = list.length > 0;
    const filtered = state.cat !== 'all' || state.col !== 'all' || state.price !== 'all' || state.q.trim();
    $('count').textContent = list.length.toLocaleString('en-IN') + ' item' + (list.length === 1 ? '' : 's') + (state.open ? ' · printed for you after you order' : ' · order on WhatsApp');
    const m = $('more');
    if (m) { m.hidden = state.shown >= list.length; m.textContent = 'Show more (' + (list.length - state.shown).toLocaleString('en-IN') + ' left)'; }
    const c = $('clear'); if (c) c.hidden = !filtered;
    /* Focus view (8 Dec 2026): with any filter on (a chip, a search, or a shared ?cat= / ?col= / ?q= link) the banners,
       carousels and shelves above the grid step aside, so the shopper lands straight on what they asked for. */
    const was = document.body.classList.contains('rw-focus');
    document.body.classList.toggle('rw-focus', !!filtered);
    const h = $('all-h');
    if (h) {
      const cat = CATS.find(([k]) => k === state.cat), bits = [];
      if (state.cat !== 'all' && cat) bits.push(cat[1] + ' ' + cat[2]);
      if (state.col !== 'all' && COLS[state.col]) bits.push(COLS[state.col]);
      if (state.q.trim()) bits.push(state.fixed ? 'Showing results for “' + state.fixed + '” (no match for “' + state.q.trim() + '”)' : '“' + state.q.trim() + '”');
      if (state.widened) { bits.length = 0; bits.push((state.fixed ? 'Showing results for “' + state.fixed + '”' : '“' + state.q.trim() + '”') + ' in the whole shop (none in ' + state.widened + ')'); }
      if (!bits.length && filtered) { const pr = PRICES.find(([k]) => k === state.price); if (pr) bits.push(pr[1]); }
      h.textContent = bits.length ? bits.join(' · ') : (ONLY ? 'Shop the range' : 'Shop the drop');
    }
    if (was !== !!filtered && !more && !ONLY) { try { window.scrollTo(0, 0); } catch (_) { /* test DOM */ } }
    if (!more) { const bar = $('cats'), on = bar && bar.querySelector('[data-cat="' + state.cat + '"]'); if (on && bar.scrollWidth > bar.clientWidth) bar.scrollLeft = Math.max(0, on.offsetLeft - 16); } // keep the chosen category chip in sight on phones
    if (!more) syncUrl();
  }
  function clearFilters() {
    state.cat = 'all'; state.col = 'all'; state.price = 'all'; state.q = ''; $('q').value = '';
    chips(); render();
  }
  function priceChips() {
    const box = $('prices'); if (!box) return;
    box.replaceChildren();
    const base = state.products.filter((p) => (state.cat === 'all' || p.cat === state.cat) && (state.col === 'all' || p.collection === state.col));
    const bands = PRICES.filter(([k]) => base.some((p) => inBand(p, k)));
    if (bands.length < 2 && state.price === 'all') { box.hidden = true; return; }
    box.hidden = false;
    [['all', 'Any price'], ...bands].forEach(([k, label]) => {
      const b = document.createElement('button'); b.type = 'button'; b.dataset.price = k; b.textContent = label + ' ';
      const n = document.createElement('small'); n.className = 'n'; n.textContent = String(base.filter((p) => inBand(p, k)).length); b.append(n);
      b.setAttribute('aria-pressed', String(state.price === k));
      b.addEventListener('click', () => { state.price = k; chips(); render(); });
      box.append(b);
    });
  }
  function chips() {
    const inCol = state.products.filter((p) => state.col === 'all' || p.collection === state.col);
    const catN = (k) => (k === 'all' ? inCol.length : inCol.filter((p) => p.cat === k).length);
    const used = new Set(state.products.map((p) => p.cat));
    const cats = $('cats'); cats.replaceChildren();
    CATS.filter(([k]) => k === 'all' || used.has(k)).forEach(([k, icon, label]) => {
      const b = document.createElement('button'); b.type = 'button'; b.dataset.cat = k; b.setAttribute('aria-pressed', String(state.cat === k));
      const i = document.createElement('i'); i.textContent = icon;
      const n = document.createElement('small'); n.className = 'n'; n.textContent = String(catN(k));
      b.append(i, document.createTextNode(label + ' '), n);
      b.addEventListener('click', () => { state.cat = k; chips(); render(); });
      cats.append(b);
    });
    priceChips();
    const cols = $('cols'); cols.replaceChildren();
    const have = [...new Set(state.products.map((p) => p.collection))].filter((c) => COLS[c]);
    if (have.length < 2) { cols.hidden = true; return; }
    ['all', ...have].forEach((k) => {
      const inCat = state.products.filter((p) => (state.cat === 'all' || p.cat === state.cat) && (k === 'all' || p.collection === k)).length;
      const b = document.createElement('button'); b.type = 'button'; b.dataset.col = k; b.textContent = (k === 'all' ? 'All collections' : COLS[k]) + ' ';
      const n = document.createElement('small'); n.className = 'n'; n.textContent = String(inCat); b.append(n);
      b.setAttribute('aria-pressed', String(state.col === k));
      b.addEventListener('click', () => { state.col = k; chips(); render(); });
      cols.append(b);
    });
  }
  function popularShelf() {
    const top = state.products.filter((p) => p.pop >= 0).sort((a, b) => a.pop - b.pop).slice(0, 8);
    if (top.length < 2) return;
    $('popular').replaceChildren(...top.map(card)); $('popular-shelf').hidden = false;
  }

  /* ---------- hero carousel ---------- */
  const LINES = [['Wear the hills.', 'Rave the night.'], ['Pahad in your', 'wardrobe.'], ['Myar pahad,', 'nayi tarang.'], ['Chai in hand,', 'rave in heart.'], ['Born in Almora,', 'made for the world.']];
  const GLOW = ['rgba(229,72,77,.38)', 'rgba(139,92,246,.4)', 'rgba(232,186,108,.32)', 'rgba(56,189,248,.3)', 'rgba(236,72,153,.35)'];
  function hero() {
    const picks = [];
    const seen = new Set();
    for (const p of [...state.products].sort((a, b) => (a.pop < 0 ? 999 : a.pop) - (b.pop < 0 ? 999 : b.pop) || a.order - b.order)) {
      const key = p.title; if (seen.has(key) || p.cat !== 'tees' && picks.length < 3) continue;
      seen.add(key); picks.push(p); if (picks.length >= 5) break;
    }
    if (!picks.length) picks.push(...state.products.slice(0, 3));
    document.querySelector('.hero').hidden = !picks.length;
    const wrap = $('slides'), dots = $('dots'); wrap.replaceChildren(); dots.replaceChildren();
    picks.forEach((p, i) => {
      const s = document.createElement('div'); s.className = 'slide'; s.style.setProperty('--glow', GLOW[i % GLOW.length]);
      s.setAttribute('role', 'group'); s.setAttribute('aria-roledescription', 'slide'); s.setAttribute('aria-label', (i + 1) + ' of ' + picks.length);
      const t = document.createElement('div');
      const tag = document.createElement('span'); tag.className = 'tag'; tag.textContent = i === 0 ? '🔥 New drop · ' + p.title : (COLS[p.collection] || 'RoamWise original') + ' · ' + p.title;
      const h = document.createElement(i === 0 ? 'h1' : 'h2'); const [a, b] = LINES[i % LINES.length];
      h.append(document.createTextNode(a + ' ')); const em = document.createElement('em'); em.textContent = b; h.append(em);
      const d = document.createElement('p'); d.textContent = p.description.slice(0, 160);
      const cta = document.createElement('div'); cta.className = 'cta';
      const go = document.createElement('button'); go.type = 'button'; go.className = 'btn gold'; go.textContent = 'Shop ' + p.title + ' →'; go.addEventListener('click', () => openProduct(p.id));
      const from = document.createElement('span'); from.className = 'from'; from.textContent = money(p.pricePaise);
      cta.append(go, from); t.append(tag, h, d, cta);
      const art = document.createElement('div'); art.className = 'art';
      const img = document.createElement('img'); img.src = p.image; img.alt = p.full; img.width = 330; img.height = 412; if (i) img.loading = 'lazy';
      art.append(img); s.append(t, art); wrap.append(s);
      const dot = document.createElement('button'); dot.type = 'button'; dot.setAttribute('role', 'tab'); dot.setAttribute('aria-label', 'Show ' + p.title);
      dot.setAttribute('aria-selected', String(i === 0)); dot.addEventListener('click', () => go_(i)); dots.append(dot);
    });
    let at = 0, timer = null;
    function go_(i) { at = (i + picks.length) % picks.length; wrap.scrollTo({ left: wrap.clientWidth * at, behavior: 'smooth' }); mark(); restart(); }
    function mark() { dots.querySelectorAll('button').forEach((b, k) => b.setAttribute('aria-selected', String(k === at))); }
    function restart() { clearInterval(timer); if (picks.length > 1 && !matchMedia('(prefers-reduced-motion: reduce)').matches) timer = setInterval(() => go_(at + 1), 5500); }
    wrap.addEventListener('scroll', () => { const i = Math.round(wrap.scrollLeft / Math.max(1, wrap.clientWidth)); if (i !== at) { at = i; mark(); } }, { passive: true });
    wrap.addEventListener('pointerdown', () => clearInterval(timer));
    restart();
  }

  /* ---------- product sheet ---------- */
  let cur = null, size = '', qty = 1;
  function openSheet(el) { el.hidden = false; document.body.style.overflow = 'hidden'; const f = el.querySelector('button,input'); if (f) f.focus({ preventScroll: true }); }
  function closeSheet(el) { el.hidden = true; if ($('pv').hidden && $('buy').hidden && (!$('req') || $('req').hidden)) document.body.style.overflow = ''; }
  document.addEventListener('click', (e) => { const x = e.target.closest('[data-close]'); if (x) closeSheet(x.closest('.sheet')); else if (e.target.classList && e.target.classList.contains('sheet')) closeSheet(e.target); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') document.querySelectorAll('.sheet:not([hidden])').forEach(closeSheet); });
  function openProduct(id) {
    const p = find(id); if (!p) return;
    ++colourRequest; // cancel pending previews, including reopening the same product
    cur = p; qty = 1; size = p.variants.length === 1 ? p.variants[0].id : '';
    count(p.id);
    $('pv-img').src = p.image; $('pv-img').alt = p.full;
    const thumbs = $('pv-thumbs');
    if (thumbs) {
      thumbs.replaceChildren(); thumbs.hidden = !p.gallery.length;
      [p.image, ...p.gallery].forEach((src, i) => {
        const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-label', i ? 'Worn photo ' + i : 'Product photo'); b.setAttribute('aria-pressed', String(!i));
        const im = document.createElement('img'); im.src = src; im.alt = ''; im.loading = 'lazy'; im.width = 64; im.height = 80; b.append(im);
        b.addEventListener('click', () => { ++colourRequest; $('pv-img').src = src; thumbs.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); });
        thumbs.append(b);
      });
    }
    $('pv-type').textContent = p.type + (COLS[p.collection] ? ' · ' + COLS[p.collection] : '');
    $('pv-name').textContent = p.title; priceInto($('pv-price'), p); $('pv-desc').textContent = p.description;
    const sz = $('pv-sizes'); sz.replaceChildren();
    /* colours (5 Dec 2026): variant labels are "<Colour> · <Size>"; swatches pick the colour, buttons the size */
    const colourOf = (v) => (v.label.includes('·') ? v.label.split('·')[0].trim() : '');
    const colours = [...new Set(p.variants.map(colourOf))].filter(Boolean);
    let pick = colours[0] || '';
    let cbox = $('pv-colours');
    if (!cbox) { cbox = document.createElement('div'); cbox.id = 'pv-colours'; cbox.className = 'swatches'; cbox.setAttribute('role', 'radiogroup'); cbox.setAttribute('aria-label', 'Choose a colour'); sz.before(cbox); }
    cbox.replaceChildren(); cbox.hidden = colours.length < 2;
    const sizesFor = () => {
      sz.replaceChildren();
      const vs = p.variants.filter((v) => colours.length < 2 || colourOf(v) === pick);
      sz.hidden = vs.length < 2 && colours.length < 2;
      if (!vs.some((v) => v.id === size)) size = vs.length === 1 ? vs[0].id : '';
      vs.forEach((v) => {
        const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'radio'); b.dataset.variant = v.id;
        b.textContent = v.label.split('·').pop().trim(); b.title = v.label; b.setAttribute('aria-checked', String(v.id === size));
        b.addEventListener('click', () => { size = v.id; sz.querySelectorAll('button').forEach((x) => x.setAttribute('aria-checked', String(x === b))); sync(); });
        sz.append(b);
      });
      sync();
    };
    colours.forEach((c) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'swatch'; b.setAttribute('role', 'radio'); b.title = c; b.setAttribute('aria-label', c);
      b.style.background = SWATCH[c] || '#888'; b.setAttribute('aria-checked', String(c === pick));
      b.addEventListener('click', () => { pick = c; cbox.querySelectorAll('button').forEach((x) => x.setAttribute('aria-checked', String(x === b))); $('pv-colour-name').textContent = c; sizesFor(); showColour(p, c); });
      cbox.append(b);
    });
    if (colours.length > 1) { const n = document.createElement('span'); n.id = 'pv-colour-name'; n.className = 'muted small'; n.textContent = pick; cbox.append(n); }
    sizesFor();
    /* Myntra-style size chart (chest, inches; Qikink's garment sheets) for the garments we have numbers for */
    let sc = $('pv-sizechart'); if (sc) sc.remove();
    const chart = /oversized graphic tee|oversized tee/i.test(p.type) ? [['XS', 40], ['S', 42], ['M', 44], ['L', 46], ['XL', 48], ['XXL', 50]]
      : /full-sleeve/i.test(p.type) ? [['S', 38], ['M', 40], ['L', 42], ['XL', 44], ['XXL', 46], ['3XL', 48]]
      : /kids' tee/i.test(p.type) ? [['5Y', 28], ['7Y', 30], ['9Y', 32], ['11Y', 34], ['13Y', 36]] : null;
    if (chart) {
      sc = document.createElement('details'); sc.id = 'pv-sizechart'; sc.className = 'sizechart';
      const sm = document.createElement('summary'); sm.textContent = '📏 Size chart' + (/oversized/i.test(p.type) ? ' · oversized fit: take your usual size' : '');
      const tb = document.createElement('table'); const r1 = document.createElement('tr'), r2 = document.createElement('tr');
      const h1 = document.createElement('th'); h1.textContent = 'Size'; const h2 = document.createElement('th'); h2.textContent = 'Chest (in)'; r1.append(h1); r2.append(h2);
      chart.forEach(([z, c]) => { const a = document.createElement('td'); a.textContent = z; const b = document.createElement('td'); b.textContent = String(c); r1.append(a); r2.append(b); });
      tb.append(r1, r2); sc.append(sm, tb); sz.after(sc);
    }
    sameDesign(p);
    sync(); openSheet($('pv'));
  }
  /* "Also on": the same design as a tee, hoodie, mug, cap… one tap away (grouped by design title). */
  function sameDesign(p) {
    const box = $('pv-also'); if (!box) return;
    box.replaceChildren();
    const others = state.products.filter((x) => x.id !== p.id && x.title === p.title && (ONLY || x.collection === p.collection)).slice(0, 10);
    box.hidden = !others.length;
    if (!others.length) return;
    const h = document.createElement('p'); h.className = 'eyebrow'; h.textContent = 'This design also on'; box.append(h);
    for (const x of others) {
      const b = document.createElement('button'); b.type = 'button'; b.dataset.also = x.id;
      b.textContent = x.type + ' · ' + money(unit(x));
      b.addEventListener('click', () => openProduct(x.id));
      box.append(b);
    }
  }
  function sync() {
    $('pv-qty').textContent = String(qty);
    const inBag = ONLY ? groupIn(bag.get().filter((l) => !(l.id === cur.id && l.variant === size))) : 0;
    const total = money(unit(cur, qty + inBag) * qty);
    $('pv-buy').textContent = size ? 'Buy now · ' + total : 'Choose a size';
    /* 31 Dec 2026: "Choose a size" stays tappable (it is pinned to the bottom of the sheet on phones) and points the
       shopper at the sizes, Myntra/Flipkart-style, instead of being a dead grey button. */
    $('pv-buy').classList.toggle('needs-size', !size); $('pv-add').disabled = !size;
    $('pv-sizes').classList.remove('nudge');
  }
  function nudgeSize() {
    const box = $('pv-sizes'); box.classList.remove('nudge'); void box.offsetWidth; box.classList.add('nudge');
    try { box.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (_) { /* old browsers */ }
    const first = box.querySelector('button:not([disabled])'); if (first) first.focus({ preventScroll: true });
  }
  $('pv-minus').addEventListener('click', () => { qty = Math.max(1, qty - 1); sync(); });
  $('pv-plus').addEventListener('click', () => { qty = Math.min(cur.maxQty, qty + 1); sync(); });
  $('pv-add').addEventListener('click', () => {
    const err = bag.add(cur.id, size, qty); if (err) { $('pv-desc').textContent = err; return; }
    $('pv-add').textContent = '✓ Added'; setTimeout(() => { $('pv-add').textContent = 'Add to bag'; }, 1400);
    $('bag-open').classList.remove('bump'); void $('bag-open').offsetWidth; $('bag-open').classList.add('bump');
  });
  $('pv-buy').addEventListener('click', () => { if (!size) { nudgeSize(); return; } buyNow(cur.id, size, qty); });
  function buyNow(id, variant, n) {
    const p = find(id); if (!p || !variant) return;
    count(id);
    const lines = bag.get(); const hit = lines.find((l) => l.id === id && l.variant === variant);
    if (!hit) { const err = bag.add(id, variant, n); if (err) { alertBag(err); return; } }
    else if (hit.qty < n) { hit.qty = Math.min(p.maxQty, n); bag.set(lines); }
    closeSheet($('pv')); openBag();
  }
  function alertBag(msg) { openBag(); $('buy-status').textContent = msg; }
  function openBag() { window.dispatchEvent(new Event('rw-bag-open')); openSheet($('buy')); }
  $('bag-open').addEventListener('click', openBag);
  $('dock-go').addEventListener('click', openBag);
  function badge() {
    const lines = bag.get(), n = lines.reduce((s, l) => s + l.qty, 0);
    $('bag-count').hidden = !n; $('bag-count').textContent = String(n);
    const sub = lines.reduce((s, l) => { const p = find(l.id); return s + (p ? p.pricePaise * l.qty : 0); }, 0);
    $('dock').hidden = !n || !$('buy').hidden;
    $('dock-text').textContent = n + ' item' + (n > 1 ? 's' : '') + ' · ' + money(ONLY ? lines.reduce((s, l) => { const p = find(l.id); return s + (p ? unit(p, groupIn(lines)) * l.qty : 0); }, 0) : sub) + (sub >= 100000 ? ' · free delivery' : '');
  }
  window.addEventListener('rw-bag', badge);
  new MutationObserver(badge).observe($('buy'), { attributes: true, attributeFilter: ['hidden'] });

  /* ---------- controls ---------- */
  let qt = null;
  $('q').addEventListener('input', () => { clearTimeout(qt); qt = setTimeout(() => { state.q = $('q').value; render(); }, 150); });
  $('sort').addEventListener('change', () => { state.sort = $('sort').value; render(); });
  if ($('more')) $('more').addEventListener('click', () => render(true));
  if ($('clear')) $('clear').addEventListener('click', clearFilters);
  if ($('clear2')) $('clear2').addEventListener('click', clearFilters);

  window.RWShop = { ready, matches, correct, search: (q) => { state.q = String(q || '').slice(0, 60); $('q').value = state.q; render(); }, setCat: (k) => { state.cat = k; chips(); render(); }, find, addPersonal, tint, bag, money, unit: (p) => unit(p, groupIn(bag.get())), isOpen: () => state.open, products: () => state.products.slice(), heroOrders: () => state.heroOrders.slice(), openProduct, openBag, openSheet, current: () => (cur ? cur.id : null) };
  ready.then(() => {
    const lines = bag.get().filter((l) => { const p = find(l.id); return p && p.variants.some((v) => v.id === l.variant); });
    bag.set(lines);
    const qs = new URLSearchParams(location.search);
    const col = qs.get('col'), cat = qs.get('cat'), q = qs.get('q'), sort = qs.get('sort'), price = qs.get('price');
    if (col && COLS[col] && state.products.some((p) => p.collection === col)) state.col = col; // ?col=film from the home banner
    if (cat && CATS.some(([k]) => k === cat) && state.products.some((p) => p.cat === cat)) state.cat = cat;
    if (price && PRICES.some(([k]) => k === price)) state.price = price;
    if (q) { state.q = q.slice(0, 60); $('q').value = state.q; }
    if (sort && ['pop', 'new', 'low', 'high', 'best', 'premium', 'az'].includes(sort)) { state.sort = sort; $('sort').value = sort; }
    if (!ONLY) hero(); chips(); if (!ONLY) popularShelf(); render(); badge();
    if (location.hash === '#bag') openBag(); // from the media shop's 'Buy direct'
    const pid = qs.get('p'); if (pid && ID.test(pid) && find(pid)) openProduct(pid); // shared product link
    const want = new URLSearchParams(location.search).get('buy');
    if (want && ID.test(want) && find(want)) openProduct(want);
    window.dispatchEvent(new Event('rw-shop-ready'));
  });
})();
