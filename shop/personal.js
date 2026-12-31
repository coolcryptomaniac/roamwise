/* "Make it personal" studio (5 Dec 2026). The buyer picks an occasion (birthday, anniversary, wedding, couple,
 * family set, squad, festivals, promotion, farewell, new baby, pet, trip, friendship or their own slogan), adds a
 * photo, names, a date and a wish, sees it on the garment, and adds it to the bag. Sets (family, couple, squad,
 * friends, trip) make one matching piece per person with their own role line ("PAPA", "MUMMY", "MINI").
 * The print file is drawn here at full print size (12 x 14 in at 300 dpi; mugs 9 x 3.5 in) and sent to
 * POST /shop/personal, which answers the sellable product with the server price. The founder sees every
 * personalised design before it prints (review window), and 3+ pieces in one order get the set price.
 * Text is drawn with canvas text (no HTML injection); photos never leave the device except inside the print file. */
(function () {
  'use strict';
  if (!window.RWShop) return;
  const S = window.RWShop;
  const API = String(window.RW_SHOP_API || 'https://roamwise-api.founder-f53.workers.dev').replace(/\/$/, '');
  const BLANK = '/shop/curated-src/_blank/';
  /* type: [label, print w px, print h px, preview blank, preview box x,y,w,h in that photo] */
  const TYPES = {
    'oversized-tee': ['Oversized tee', 3600, 4200, 'tee-black-front.png', [129, 120, 250, 292]],
    'classic-tee': ['Classic tee', 3600, 4200, 'tee-black-front.png', [129, 120, 250, 292]],
    'hoodie': ['Hoodie', 3600, 4200, 'hoodie-back.png', [322, 500, 380, 443]],
    'sweatshirt': ['Sweatshirt', 3600, 4200, 'sweatshirt-back.png', [355, 360, 310, 362]],
    'womens-tee': ["Women's tee", 3000, 3510, 'womens-tee.png', [370, 380, 300, 350]],
    'crop-top': ['Crop top', 2700, 3150, 'crop-top.png', [408, 470, 220, 257]],
    'kids-tee': ["Kids' tee", 2400, 2790, 'kids-tee.png', [380, 330, 272, 316]],
    'baby-tee': ['Baby tee', 2700, 3150, 'baby-tee.png', [385, 400, 270, 315]],
    'mug': ['Black mug', 2700, 1050, 'mug.png', [458, 390, 380, 420]],
    'white-mug': ['White mug', 2700, 1050, 'white-mug.png', [440, 330, 400, 450]],
  };
  /* key: [emoji, label, headline, small line, set roles (one piece each) or null] */
  const OCC = [
    ['birthday', '🎂', 'Birthday', 'HAPPY BIRTHDAY', 'Make a wish', null],
    ['anniversary', '💍', 'Anniversary', 'HAPPY ANNIVERSARY', '10 years of us', ['HIS', 'HERS']],
    ['wedding', '💒', 'Wedding', 'JUST MARRIED', 'Forever starts today', ['BRIDE', 'GROOM', 'BRIDE SQUAD', 'GROOM SQUAD']],
    ['couple', '❤️', 'Couple', 'BETTER TOGETHER', 'Since 2019', ['KING', 'QUEEN']],
    ['family', '👨‍👩‍👧', 'Family set', 'THE PANDEYS', 'Est. 2016', ['PAPA', 'MUMMY', 'MINI ME', 'LITTLE ONE']],
    ['squad', '👯', 'Squad', 'SQUAD GOALS', 'One trip. Many memories.', ['CAPTAIN', 'CREW', 'CREW', 'CREW']],
    ['friendship', '🤝', 'Friends', 'BEST FRIENDS', 'Since school', ['BEST', 'FRIENDS']],
    ['trip', '🏔', 'Trip', 'KUMAON TRIP 2026', 'Altitude: high. Mood: higher.', ['TRIP LEAD', 'NAVIGATOR', 'SNACK MANAGER', 'PHOTOGRAPHER']],
    ['fest', '🎸', 'College fest', 'FEST SQUAD 2027', 'Four nights. Zero sleep.', ['FRONT ROW HEAD', 'FOOD STALL MINISTER', 'DJ REQUESTS DEPT', 'LOST AGAIN']],
    ['baby', '👶', 'New baby', 'HELLO WORLD', 'Arrived with love', ['NEW DAD', 'NEW MOM', 'BIG SIS', 'BIG BRO']],
    ['diwali', '🪔', 'Diwali', 'HAPPY DIWALI', 'Light, love and laddoos', ['PAPA', 'MUMMY', 'MINI ME', 'LITTLE ONE']],
    ['holi', '🎨', 'Holi', 'HOLI HAI!', 'Bura na mano', null],
    ['rakhi', '🧵', 'Rakhi', 'BHAI–BEHEN FOREVER', 'Raksha Bandhan 2026', ['BHAI', 'BEHEN']],
    ['ghughutiya', '🐦', 'Ghughutiya', 'GHUGHUTIYA', 'Kale kauva kale · Uttarayani', null],
    ['christmas', '🎄', 'Christmas', 'MERRY CHRISTMAS', 'Ho ho ho', ['PAPA ELF', 'MAMA ELF', 'MINI ELF']],
    ['newyear', '🎆', 'New Year', 'HELLO 2027', 'New year, same chai', null],
    ['eid', '🌙', 'Eid', 'EID MUBARAK', 'With love', null],
    ['promotion', '🚀', 'Promotion', 'PROMOTED!', 'Level up unlocked', null],
    ['farewell', '🎓', 'Farewell / graduation', 'CLASS OF 2026', 'Memories loading…', null],
    ['pet', '🐾', 'Pet parent', 'PROUD PET PARENT', 'My dog is my therapist', null],
    ['custom', '✍️', 'Own slogan', 'YOUR WORDS HERE', '', null],
  ];
  const COLORS = [['Gold', '#E8BA6C'], ['Cream', '#F6EAD3'], ['Neon pink', '#FF5DA2'], ['Sky', '#7CC7FF'], ['Mint', '#7EF0C1'], ['Black ink', '#151515'], ['Navy ink', '#1f2a4d'], ['Maroon ink', '#7a1f2e']];
  /* garment colours (Qikink blanks; which ones a product really has comes back from the server) [name, hex, light] */
  const GARMENTS = [['Black', '#141414', 0], ['Navy Blue', '#1f2a4d', 0], ['Maroon', '#6b1a2a', 0], ['Bottle Green', '#1e4d36', 0], ['White', '#f7f7f5', 1], ['Off White', '#efe9dc', 1],
    ['Lavender', '#c9b8e8', 1], ['Baby Pink', '#f6c8d4', 1], ['Grey Melange', '#b9b9bd', 1], ['Baby Blue', '#b9d8f2', 1]];
  const DARK_INK = new Set(['#151515', '#1f2a4d', '#7a1f2e']);
  const STYLES = [['photo', 'Photo'], ['poster', 'Film poster'], ['bold', 'Bold type'], ['retro', 'Retro']];
  const $ = (id) => document.getElementById(id);
  const el = (t, c, txt) => { const e = document.createElement(t); if (c) e.className = c; if (txt != null) e.textContent = txt; return e; };
  const FONT = 'Outfit, "Noto Sans Devanagari", "Nirmala UI", system-ui, sans-serif';
  const SCRIPT = '"Brush Script MT", "Segoe Script", "Snell Roundhand", cursive';
  const st = { occ: OCC[0], type: 'oversized-tee', style: 'photo', color: COLORS[0][1], garment: GARMENTS[0], photo: null, head: OCC[0][3], name: '', date: '', small: OCC[0][4], members: [] };
  const blanks = {};
  const blank = (f) => blanks[f] || (blanks[f] = new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = BLANK + f; }));

  /* ---------- drawing ---------- */
  function fitText(ctx, txt, maxW, size, weight, family) {
    let s = size;
    do { ctx.font = weight + ' ' + s + 'px ' + family; if (ctx.measureText(txt).width <= maxW) break; s -= Math.max(2, s * 0.04); } while (s > 20);
    return s;
  }
  function line(ctx, txt, x, y, maxW, size, weight, family, color, opts = {}) {
    if (!txt) return y;
    const s = fitText(ctx, txt, maxW, size, weight, family);
    ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    if (opts.stroke) { ctx.lineWidth = s * 0.06; ctx.strokeStyle = opts.stroke; ctx.lineJoin = 'round'; ctx.strokeText(txt, x, y); }
    if (opts.shadow) { ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = s * 0.12; ctx.shadowOffsetY = s * 0.04; ctx.fillText(txt, x, y); ctx.restore(); } else ctx.fillText(txt, x, y);
    return y + s * (opts.gap || 1.12);
  }
  function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function photoIn(ctx, img, x, y, w, h, shape, color) {
    ctx.save();
    if (shape === 'circle') { ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2, Math.min(w, h) / 2, 0, Math.PI * 2); } else roundRect(ctx, x, y, w, h, Math.min(w, h) * 0.08);
    ctx.clip();
    const s = Math.max(w / img.width, h / img.height), iw = img.width * s, ih = img.height * s;
    ctx.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2.6, iw, ih);
    ctx.restore();
    ctx.save(); ctx.lineWidth = Math.max(8, w * 0.018); ctx.strokeStyle = color;
    if (shape === 'circle') { ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2, Math.min(w, h) / 2, 0, Math.PI * 2); } else roundRect(ctx, x, y, w, h, Math.min(w, h) * 0.08);
    ctx.stroke(); ctx.restore();
  }
  function sparkle(ctx, x, y, r, color) { ctx.save(); ctx.fillStyle = color; ctx.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, rr = i % 2 ? r * 0.28 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } ctx.closePath(); ctx.fill(); ctx.restore(); }
  /* d: { head, name, date, small, photo, style, color } */
  function draw(ctx, W, H, d) {
    ctx.clearRect(0, 0, W, H);
    const c = d.color, cream = d.alt || '#F6EAD3', mug = W / H > 2;
    if (mug) {
      const ph = d.photo ? H * 0.86 : 0;
      if (d.photo) photoIn(ctx, d.photo, W * 0.04, H * 0.07, ph, ph, d.style === 'photo' ? 'round' : 'circle', c);
      const tx = d.photo ? W * 0.04 + ph + (W - (W * 0.04 + ph)) / 2 : W / 2, tw = d.photo ? W - ph - W * 0.12 : W * 0.9;
      let y = H * 0.12;
      y = line(ctx, d.head, tx, y, tw, H * 0.24, 800, FONT, c, { shadow: true });
      if (d.name) y = line(ctx, d.name, tx, y + H * 0.02, tw, H * 0.22, 400, SCRIPT, cream);
      if (d.date) y = line(ctx, d.date, tx, y + H * 0.02, tw, H * 0.1, 600, FONT, c);
      if (d.small) line(ctx, d.small, tx, y + H * 0.01, tw, H * 0.08, 500, FONT, cream);
      return;
    }
    const cx = W / 2, maxW = W * 0.9;
    if (d.style === 'poster' && d.photo) { // the photo melts into the cloth, then title, names and a credit line, like a film poster
      const ph = H * 0.68, off = document.createElement('canvas'); off.width = W; off.height = ph;
      const o = off.getContext('2d'), k = Math.max(W / d.photo.width, ph / d.photo.height), iw = d.photo.width * k, ih = d.photo.height * k;
      o.drawImage(d.photo, (W - iw) / 2, (ph - ih) / 2.6, iw, ih);
      o.globalCompositeOperation = 'destination-in';
      for (const [x0, y0, x1, y1, a, b] of [[0, 0, W, 0, 0.12, 0.88], [0, 0, 0, ph, 0.07, 0.66]]) {
        const g = o.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(a, '#000'); g.addColorStop(b, '#000'); g.addColorStop(1, 'rgba(0,0,0,0)'); o.fillStyle = g; o.fillRect(0, 0, W, ph);
      }
      ctx.drawImage(off, 0, 0);
      let y = H * 0.57;
      if (d.name) y = line(ctx, 'STARRING ' + d.name.toUpperCase(), cx, y, maxW * 0.86, W * 0.05, 700, FONT, cream, { shadow: true, gap: 1.3 });
      y = line(ctx, d.head, cx, y, maxW, W * 0.2, 900, FONT, c, { shadow: true, gap: 1.06 });
      if (d.small) y = line(ctx, d.small, cx, y + H * 0.005, maxW, W * 0.06, 500, FONT, cream, { gap: 1.35 });
      line(ctx, (d.date ? d.date + ' · ' : '') + 'NO SLEEP · NO REGRETS · NOW SHOWING EVERYWHERE', cx, y + H * 0.004, maxW * 0.9, W * 0.032, 600, FONT, c);
      return;
    }
    if (d.style === 'poster') d = { ...d, style: 'bold' };
    if (d.style === 'photo' && !d.photo) d = { ...d, style: 'bold' }; // no photo yet: big type reads better
    if (d.style === 'photo') {
      let y = H * 0.03;
      y = line(ctx, d.head, cx, y, maxW, W * 0.12, 800, FONT, c, { shadow: true });
      if (d.photo) { const s = W * 0.72; photoIn(ctx, d.photo, (W - s) / 2, y + H * 0.01, s, s * 1.05, 'round', c); y += s * 1.05 + H * 0.035; }
      else { for (let i = 0; i < 3; i++) sparkle(ctx, W * (0.3 + i * 0.2), y + H * 0.06, W * 0.04, c); y += H * 0.14; }
      if (d.name) y = line(ctx, d.name, cx, y, maxW, W * 0.13, 400, SCRIPT, cream, { shadow: true, gap: 1.05 });
      if (d.date) y = line(ctx, d.date, cx, y + H * 0.005, maxW, W * 0.055, 700, FONT, c);
      if (d.small) line(ctx, d.small, cx, y + H * 0.005, maxW, W * 0.045, 500, FONT, cream);
    } else if (d.style === 'bold') {
      const words = String(d.head || '').split(/\s+/).filter(Boolean);
      const rows = words.length > 3 ? [words.slice(0, Math.ceil(words.length / 2)).join(' '), words.slice(Math.ceil(words.length / 2)).join(' ')] : words;
      let y = H * 0.06;
      if (d.photo) { const s = W * 0.42; photoIn(ctx, d.photo, (W - s) / 2, y, s, s, 'circle', c); y += s + H * 0.03; }
      rows.forEach((r, i) => { y = line(ctx, r, cx, y, maxW, W * (d.photo ? 0.16 : 0.24), 900, FONT, i % 2 ? cream : c, { gap: 0.98 }); });
      if (d.name) y = line(ctx, d.name, cx, y + H * 0.01, maxW, W * 0.12, 400, SCRIPT, c, { shadow: true });
      if (d.date) y = line(ctx, '— ' + d.date + ' —', cx, y + H * 0.005, maxW, W * 0.05, 700, FONT, cream);
      if (d.small) line(ctx, d.small, cx, y, maxW, W * 0.045, 500, FONT, c);
    } else {
      /* retro: sunset stripes behind a circle photo / name, headline in outlined block letters */
      let y = H * 0.04;
      y = line(ctx, d.head, cx, y, maxW, W * 0.13, 900, FONT, c, { stroke: '#2a1408' });
      const r = W * 0.36, cy = y + r + H * 0.01;
      ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
      const bands = ['#FF5DA2', '#FF8A3D', '#FFC24B', '#E8BA6C', '#7CC7FF'];
      bands.forEach((b, i) => { ctx.fillStyle = b; ctx.fillRect(cx - r, cy - r + i * (2 * r / bands.length), 2 * r, 2 * r / bands.length + 2); });
      ctx.restore();
      if (d.photo) photoIn(ctx, d.photo, cx - r * 0.8, cy - r * 0.8, r * 1.6, r * 1.6, 'circle', cream);
      else { ctx.fillStyle = '#1a1020'; ctx.beginPath(); ctx.moveTo(cx - r, cy + r * 0.5); ctx.lineTo(cx - r * 0.3, cy - r * 0.35); ctx.lineTo(cx, cy + r * 0.05); ctx.lineTo(cx + r * 0.35, cy - r * 0.5); ctx.lineTo(cx + r, cy + r * 0.5); ctx.closePath(); ctx.fill(); }
      y = cy + r + H * 0.03;
      if (d.name) y = line(ctx, d.name, cx, y, maxW, W * 0.12, 400, SCRIPT, cream, { shadow: true });
      if (d.date) y = line(ctx, d.date, cx, y + H * 0.005, maxW, W * 0.055, 800, FONT, c);
      if (d.small) line(ctx, d.small, cx, y, maxW, W * 0.045, 500, FONT, cream);
    }
  }
  async function preview(canvas, type, d) {
    const t = TYPES[type], img = await blank(t[3]);
    const ctx = canvas.getContext('2d');
    if (!img) { canvas.width = 600; canvas.height = 700; ctx.fillStyle = '#111'; ctx.fillRect(0, 0, 600, 700); }
    else {
      canvas.width = img.width; canvas.height = img.height; ctx.drawImage(img, 0, 0);
      const g = TYPES[type][1] / TYPES[type][2] > 2 ? null : st.garment;
      if (g && g[0] !== 'Black') { // tint the black blank: dark pixels are the garment, its folds keep their shading
        const px = ctx.getImageData(0, 0, canvas.width, canvas.height), a = px.data;
        const [r, gg, b] = [1, 3, 5].map((i) => parseInt(g[1].slice(i, i + 2), 16));
        for (let i = 0; i < a.length; i += 4) {
          const L = (a[i] * 0.3 + a[i + 1] * 0.59 + a[i + 2] * 0.11) / 255;
          if (L > 0.42) continue;
          const k = g[2] ? 0.88 + L * 0.7 : 0.75 + L * 1.6, m = Math.min(1, (0.42 - L) / 0.08);
          a[i] = a[i] * (1 - m) + Math.min(255, r * k) * m; a[i + 1] = a[i + 1] * (1 - m) + Math.min(255, gg * k) * m; a[i + 2] = a[i + 2] * (1 - m) + Math.min(255, b * k) * m;
        }
        ctx.putImageData(px, 0, 0);
      }
    }
    const [bx, by, bw, bh] = img ? t[4] : [60, 60, 480, 560];
    const art = document.createElement('canvas'); art.width = Math.round(t[1] / 4); art.height = Math.round(t[2] / 4);
    const a = art.getContext('2d'); a.save(); a.scale(0.25, 0.25); draw(a, t[1], t[2], d); a.restore();
    const s = Math.min(bw / art.width, bh / art.height);
    ctx.globalAlpha = 0.96; ctx.drawImage(art, bx + (bw - art.width * s) / 2, by, art.width * s, art.height * s); ctx.globalAlpha = 1;
  }

  /* ---------- the studio sheet ---------- */
  let sheet, cv, msg, membersBox, addBtn;
  function build() {
    sheet = el('div', 'sheet right'); sheet.id = 'pz'; sheet.hidden = true; sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true'); sheet.setAttribute('aria-labelledby', 'pz-title');
    const card = el('div', 'sheet-card pz'); const x = el('button', 'x', '✕'); x.type = 'button'; x.setAttribute('data-close', ''); x.setAttribute('aria-label', 'Close');
    const h = el('h2', '', 'Make it personal ✨'); h.id = 'pz-title';
    card.append(x, h, el('p', 'muted small', 'Your photo, names and wishes on a tee, hoodie or mug. Printed just for you, delivered in about a week.'));
    const occ = el('div', 'pz-occ'); occ.setAttribute('role', 'radiogroup'); occ.setAttribute('aria-label', 'Occasion');
    /* the campus page shows student occasions first */
    const FIRST = ['fest', 'squad', 'friendship', 'farewell', 'trip', 'birthday', 'couple', 'custom'];
    (window.RW_SHOP_ONLY ? [...FIRST.map((k) => OCC.find((o) => o[0] === k)), ...OCC.filter((o) => !FIRST.includes(o[0]))] : OCC).forEach((o) => { const b = el('button', 'pz-chip', o[1] + ' ' + o[2]); b.type = 'button'; b.dataset.k = o[0]; b.setAttribute('aria-pressed', String(o === st.occ)); b.addEventListener('click', () => pickOcc(o)); occ.append(b); });
    cv = el('canvas', 'pz-cv'); cv.setAttribute('aria-label', 'Preview of your design');
    const prev = el('div', 'pz-prev'); prev.append(cv);
    const form = el('div', 'pz-form');
    const field = (label, key, ph, max) => { const l = el('label', '', label); const i = el('input'); i.value = st[key]; i.placeholder = ph; i.maxLength = max; i.id = 'pz-' + key; i.addEventListener('input', () => { st[key] = i.value; redraw(); }); l.append(i); return l; };
    const photoL = el('label', 'pz-photo', '📷 Add a photo (optional)'); const pi = el('input'); pi.type = 'file'; pi.accept = 'image/*'; pi.addEventListener('change', () => loadPhoto(pi.files && pi.files[0])); photoL.append(pi);
    const style = el('div', 'pz-row'); STYLES.forEach(([k, l]) => { const b = el('button', 'pz-chip small', l); b.type = 'button'; b.dataset.s = k; b.setAttribute('aria-pressed', String(k === st.style)); b.addEventListener('click', () => { st.style = k; style.querySelectorAll('button').forEach((y) => y.setAttribute('aria-pressed', String(y === b))); redraw(); }); style.append(b); });
    const col = el('div', 'pz-row'); COLORS.forEach(([l, v]) => { const b = el('button', 'pz-dot'); b.type = 'button'; b.style.background = v; b.title = l; b.setAttribute('aria-label', l); b.setAttribute('aria-pressed', String(v === st.color)); b.addEventListener('click', () => { st.color = v; col.querySelectorAll('button').forEach((y) => y.setAttribute('aria-pressed', String(y === b))); redraw(); }); col.append(b); });
    const gar = el('div', 'pz-row'); GARMENTS.forEach((g) => { const b = el('button', 'pz-dot'); b.type = 'button'; b.style.background = g[1]; b.title = g[0]; b.setAttribute('aria-label', g[0] + ' garment'); b.setAttribute('aria-pressed', String(g === st.garment));
      b.addEventListener('click', () => {
        st.garment = g; gar.querySelectorAll('button').forEach((y) => y.setAttribute('aria-pressed', String(y === b)));
        if (g[2] !== DARK_INK.has(st.color) ? true : false) { /* light garment needs dark ink and vice versa */
          if (g[2] && !DARK_INK.has(st.color)) st.color = '#151515'; else if (!g[2] && DARK_INK.has(st.color)) st.color = COLORS[0][1];
          col.querySelectorAll('button').forEach((y) => y.setAttribute('aria-pressed', String(y.style.background && y.title && COLORS.find((cc) => cc[0] === y.title)[1] === st.color)));
        }
        redraw();
      }); gar.append(b); });
    const typeL = el('label', '', 'Product'); const ts = el('select'); ts.id = 'pz-type'; Object.entries(TYPES).forEach(([k, t]) => ts.append(new Option(t[0], k))); ts.value = st.type; ts.addEventListener('change', () => { st.type = ts.value; redraw(); }); typeL.append(ts);
    const sizeL = el('label', '', 'Size (adults)'); const ss = el('select'); ss.id = 'pz-size'; ['xs', 's', 'm', 'l', 'xl', 'xxl'].forEach((z) => ss.append(new Option(z.toUpperCase(), z))); ss.value = 'm'; sizeL.append(ss);
    membersBox = el('div', 'pz-members');
    const rights = el('label', 'tick'); const rc = el('input'); rc.type = 'checkbox'; rc.id = 'pz-rights'; rights.append(rc, document.createTextNode(' The photo and words are mine to use (no celebrities, logos or film stills).'));
    addBtn = el('button', 'btn gold big', 'Add to bag'); addBtn.type = 'button'; addBtn.addEventListener('click', addToBag);
    msg = el('p', 'muted small'); msg.setAttribute('role', 'status');
    form.append(field('Headline', 'head', 'HAPPY BIRTHDAY', 40), field('Name(s)', 'name', 'Riya & Arjun', 40), field('Date or number', 'date', '12 · 12 · 2026', 30), field('Small line', 'small', 'Make a wish', 60),
      photoL, el('b', 'pz-h', 'Style'), style, el('b', 'pz-h', 'Garment colour'), gar, el('b', 'pz-h', 'Ink colour'), col, typeL, sizeL, membersBox, rights, addBtn, msg,
      el('p', 'tiny', 'Shop price + ₹100 personalisation fee per piece. 3 or more personalised pieces in one order get the set price (10% off). Every design is checked (automatically and by us) before printing: no nudity, hate, celebrities, brand logos or film characters.'));
    const body = el('div', 'pz-body'); body.append(prev, form);
    card.append(occ, body); sheet.append(card); document.body.append(sheet);
  }
  function pickOcc(o) {
    st.occ = o; st.head = o[3]; st.small = o[4];
    if (o[0] === 'fest') { st.style = 'poster'; sheet.querySelectorAll('.pz-chip[data-s]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.s === 'poster'))); }
    sheet.querySelectorAll('.pz-chip[data-k]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.k === o[0])));
    ['head', 'small'].forEach((k) => { $('pz-' + k).value = st[k]; });
    st.members = o[5] ? o[5].map((role, i) => ({ role, name: '', type: /MINI|LITTLE|BIG|BABY|KID|ELF$/.test(role) && i > 1 ? 'kids-tee' : st.type, on: i < 2 || o[0] === 'family' })) : [];
    renderMembers(); redraw();
  }
  function renderMembers() {
    membersBox.replaceChildren();
    $('pz-type').closest('label').hidden = st.members.length > 0;
    if (!st.members.length) { addBtn.textContent = 'Add to bag'; return; }
    membersBox.append(el('b', 'pz-h', 'Matching set: one piece each'));
    st.members.forEach((m) => {
      const row = el('div', 'pz-mem');
      const on = el('input'); on.type = 'checkbox'; on.checked = m.on; on.setAttribute('aria-label', 'Include ' + m.role); on.addEventListener('change', () => { m.on = on.checked; count(); });
      const role = el('input'); role.value = m.role; role.maxLength = 20; role.setAttribute('aria-label', 'Role line'); role.addEventListener('input', () => { m.role = role.value; redraw(m); });
      const ty = el('select'); ty.setAttribute('aria-label', 'Product'); Object.entries(TYPES).forEach(([k, t]) => ty.append(new Option(t[0], k))); ty.value = m.type; ty.addEventListener('change', () => { m.type = ty.value; redraw(m); });
      role.addEventListener('focus', () => redraw(m));
      row.append(on, role, ty); membersBox.append(row);
    });
    const more = el('button', 'link', '+ Add a person'); more.type = 'button';
    more.addEventListener('click', () => { if (st.members.length < 8) { st.members.push({ role: 'NEW', name: '', type: st.type, on: true }); renderMembers(); } });
    membersBox.append(more); count();
  }
  const count = () => { const n = st.members.filter((m) => m.on).length; addBtn.textContent = n ? 'Add ' + n + ' matching piece' + (n > 1 ? 's' : '') + ' to bag' : 'Pick at least one person'; };
  const spec = (m) => ({ alt: st.garment[2] ? '#2b2b2b' : '#F6EAD3', head: m ? (m.role || st.head) : st.head, name: st.name, date: st.date, small: m ? st.head + (st.small ? ' · ' + st.small : '') : st.small, photo: st.photo, style: st.style, color: st.color });
  let rt = 0;
  function redraw(m) { clearTimeout(rt); rt = setTimeout(() => preview(cv, m ? m.type : (st.members[0] && st.members[0].type) || st.type, spec(m || st.members.find((x) => x.on))), 60); }
  function loadPhoto(f) {
    if (!f) return;
    if (!/^image\//.test(f.type) || f.size > 25 * 1024 * 1024) { msg.textContent = 'Please pick a photo (JPG or PNG, up to 25 MB).'; return; }
    const r = new FileReader();
    r.onload = () => { const i = new Image(); i.onload = () => { st.photo = i; if (i.width < 700) msg.textContent = 'This photo is small, so it may print soft. A bigger one will look sharper.'; else msg.textContent = ''; redraw(); }; i.src = r.result; };
    r.readAsDataURL(f);
  }
  const blobOf = (c, type, q) => new Promise((ok) => c.toBlob(ok, type, q));
  async function make(type, d) {
    const t = TYPES[type];
    const pc = document.createElement('canvas'); pc.width = t[1]; pc.height = t[2]; draw(pc.getContext('2d'), t[1], t[2], d);
    const mc = document.createElement('canvas'); await preview(mc, type, d);
    const kc = document.createElement('canvas'); const ks = 640 / Math.max(t[1], t[2]); kc.width = Math.round(t[1] * ks); kc.height = Math.round(t[2] * ks);
    const kx = kc.getContext('2d'); kx.fillStyle = '#111'; kx.fillRect(0, 0, kc.width, kc.height); kx.drawImage(pc, 0, 0, kc.width, kc.height);
    const fd = new FormData();
    fd.append('type', type); fd.append('occasion', st.occ[0]); fd.append('title', [d.head, d.name].filter(Boolean).join(' · ').slice(0, 60));
    fd.append('text', [d.head, d.name, d.date, d.small].filter(Boolean).join(' · ').slice(0, 400)); fd.append('rights', 'yes');
    fd.append('print', await blobOf(pc, 'image/png'), 'print.png'); fd.append('mockup', await blobOf(mc, 'image/jpeg', 0.86), 'mockup.jpg'); fd.append('check', await blobOf(kc, 'image/jpeg', 0.8), 'check.jpg');
    const r = await fetch(API + '/shop/personal', { method: 'POST', body: fd }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (!r || !r.ok || !j.product) throw new Error(j.message || 'Could not save your design. Please try again.');
    if (j.notice) notice = j.notice;
    return j.product;
  }
  let notice = '';
  async function addToBag() {
    notice = '';
    if (!$('pz-rights').checked) { msg.textContent = 'Please tick the box to confirm the photo and words are yours to use.'; return; }
    if (!String(st.head || st.name).trim()) { msg.textContent = 'Add a headline or a name.'; return; }
    const jobs = st.members.length ? st.members.filter((m) => m.on).map((m) => [m.type, spec(m)]) : [[st.type, spec(null)]];
    if (!jobs.length) return;
    addBtn.disabled = true;
    try {
      for (let i = 0; i < jobs.length; i++) {
        msg.textContent = 'Preparing print-quality file ' + (i + 1) + ' of ' + jobs.length + '…';
        const p = await make(jobs[i][0], jobs[i][1]);
        S.addPersonal(p);
        const z = $('pz-size').value, gname = st.garment[0];
        const inColour = p.variants.filter((x) => String(x.label).split('·')[0].trim() === gname);
        if (!inColour.length && gname !== 'Black') notice = gname + ' is not available for this product yet, so it was added in Black. You can remove it from the bag.';
        const pool = inColour.length ? inColour : p.variants.filter((x) => /^black/i.test(x.label)).concat(p.variants);
        const v = pool.find((x) => x.id.endsWith('-' + z)) || pool.find((x) => /-m$/.test(x.id)) || pool[0];
        const err = S.bag.add(p.id, v.id, 1); if (err) throw new Error(err);
      }
      msg.textContent = '✓ Added to your bag.' + (notice ? ' ' + notice : '');
      sheet.hidden = true; S.openBag();
    } catch (e) { msg.textContent = e.message || 'Something went wrong. Please try again.'; }
    addBtn.disabled = false;
  }
  function open(occKey) {
    if (!sheet) { build(); pickOcc(OCC.find((o) => o[0] === occKey) || OCC[0]); }
    else if (occKey) pickOcc(OCC.find((o) => o[0] === occKey) || st.occ);
    S.openSheet(sheet); redraw();
  }
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-pz]'); if (b) { e.preventDefault(); open(b.dataset.pz || ''); } });
  if (/[?&]personal=/.test(location.search)) S.ready.then(() => open(new URLSearchParams(location.search).get('personal')));
  window.RWPersonal = { open, draw };
})();
