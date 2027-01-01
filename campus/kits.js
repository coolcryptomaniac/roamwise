/* Fest kits and sharing (1 Jan 2027). A kit is only a quick way to fill the bag: pick one design and your size, and matching pieces go in.
 * The Worker finds the kit in the order and sets the price (CAMPUS.kits in worker/lib/shop-discount.js); the figures here are for show and
 * tests/campus-kits.test.mjs keeps them equal. Sharing builds the link, QR and story picture on the phone; nothing is posted for anyone. */
(function () {
  'use strict';
  const S = window.RWShop, F = window.RW_FEST; if (!S || !F) return;
  const YUGA = 'book-yuga-the-silicon-age-compact';
  /* id: [pieces as [product short code or book id, how many], fest price in rupees] */
  const KITS = window.RW_KITS = {
    'full-story': [[['ct', 1], ['mg', 1], [YUGA, 1]], 1599], 'front-row': [[['ct', 1], ['cp', 1]], 1449],
    'chai-chapters': [[['mg', 2], [YUGA, 1]], 1299], 'winter-night': [[['hd', 1], ['mg', 1]], 2499], wing: [[['ct', 5], ['mg', 5]], 5740],
  };
  const $ = (id) => document.getElementById(id), el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  const rs = (n) => '₹' + n.toLocaleString('en-IN'), design = (d, short) => S.find('auto-20270101-' + d + '--' + short);
  let via = ''; try { const o = JSON.parse(localStorage.getItem('rwShopVia') || 'null'); if (o && o.until > Date.now()) via = o.v; } catch (_) { /* private mode */ }
  const link = (kit) => 'https://roamwise.co.in/campus/' + (via || kit ? '?' : '') + [via && 'via=' + encodeURIComponent(via), kit && 'kit=' + kit].filter(Boolean).join('&');

  /* ---------- kit sheet ---------- */
  const sheet = $('kit'); let kit = '';
  const nameOf = (k) => document.querySelector('[data-kit="' + k + '"] b').textContent;
  function sizes() { const p = design($('kit-design').value, KITS[kit][0].some(([s]) => s === 'hd') ? 'hd' : 'ct'); return p ? p.variants.filter((v) => /^black-/.test(v.id)) : []; }
  function drawSizes() {
    const wear = KITS[kit][0].find(([s]) => s === 'ct' || s === 'hd'), box = $('kit-sizes'); box.replaceChildren(); if (!wear) return;
    for (let i = 0; i < wear[1]; i++) {
      const l = el('label', '', wear[1] > 1 ? 'Size for person ' + (i + 1) : wear[0] === 'hd' ? 'Hoodie size' : 'Tee size'), s = el('select');
      s.append(new Option('Choose a size', '')); sizes().forEach((v) => s.append(new Option(v.id.split('-').pop().toUpperCase(), v.id))); l.append(s); box.append(l);
    }
  }
  function openKit(k) {
    if (!KITS[k] || !sheet) return; kit = k;
    $('kit-name').textContent = nameOf(k); $('kit-price').textContent = rs(KITS[k][1]); $('kit-msg').textContent = '';
    $('kit-book').hidden = !KITS[k][0].some(([s]) => s === YUGA);
    const d = $('kit-design'), was = d.value; d.replaceChildren();
    F.designs.forEach((x) => { const p = design(x, 'ct'); if (p && KITS[k][0].every(([s]) => s === YUGA || design(x, s))) d.append(new Option(p.title, x)); });
    if (was && [...d.options].some((o) => o.value === was)) d.value = was;
    pic(); drawSizes(); S.openSheet(sheet);
  }
  function pic() { const p = design($('kit-design').value, KITS[kit][0][0][0]); if (p) { $('kit-img').src = p.image; $('kit-img').alt = p.full; } }
  function add() {
    const picks = [...$('kit-sizes').querySelectorAll('select')].map((s) => s.value);
    if (picks.some((v) => !v)) { $('kit-msg').textContent = 'Choose every size first.'; return; }
    const before = S.bag.get(), rows = [];
    for (const [s, n] of KITS[kit][0]) {
      const p = s === YUGA ? S.find(YUGA) : design($('kit-design').value, s); if (!p) { $('kit-msg').textContent = 'One item is not available just now. Please try another design.'; return; }
      if (s === 'ct' || s === 'hd') picks.forEach((v) => rows.push([p.id, v, 1])); else rows.push([p.id, p.variants[0].id, n]);
    }
    for (const x of rows) { const e = S.bag.add(...x); if (e) { S.bag.set(before); $('kit-msg').textContent = e; return; } }
    sheet.hidden = true; S.openBag();
  }

  /* ---------- sharing ---------- */
  const TEXT = { '': 'Fest week tees, hoodies and mugs. Sleep is cancelled 😴🚫 Pre-order here:', wing: 'Wing order for fest week! Tees drop to ₹699 when we order 10 pieces together. Reply with your design and size (S to XXL), and I will place one order. Designs:' };
  const wa = (k) => 'https://wa.me/?text=' + encodeURIComponent((TEXT[k] || 'Look at this fest kit: ' + nameOf(k) + ' for ' + rs(KITS[k][1]) + '.') + '\n' + link(k));
  const script = (src) => new Promise((ok, no) => { const s = el('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.append(s); });
  async function qr(text, px) {
    if (!window.QRCode) await script('/vendor/qrcodejs/1.0.0/qrcode.min.js');
    const box = el('div'); new window.QRCode(box, { text, width: px, height: px, correctLevel: window.QRCode.CorrectLevel.M });
    const c = el('canvas'); c.width = c.height = px; c.getContext('2d').drawImage(box.querySelector('canvas'), 0, 0); return c; // a copy: the library hides its own canvas later
  }
  const load = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
  async function story(to) {
    const c = el('canvas'); c.width = 1080; c.height = 1920; const x = c.getContext('2d');
    if (document.fonts) await Promise.all(['800 130px Outfit', '600 44px Outfit'].map((f) => document.fonts.load(f))).catch(() => {});
    const g = x.createLinearGradient(0, 0, 1080, 1920); g.addColorStop(0, '#12081f'); g.addColorStop(0.55, '#2a0f3a'); g.addColorStop(1, '#0a0710'); x.fillStyle = g; x.fillRect(0, 0, 1080, 1920);
    const [im, code] = await Promise.all([load('/campus/img/hero.webp'), qr(to, 300)]);
    x.textAlign = 'center'; x.fillStyle = '#f6ead4'; x.font = '800 130px Outfit, sans-serif'; x.fillText('SLEEP IS', 540, 330); x.fillStyle = '#f5a623'; x.fillText('CANCELLED.', 540, 455);
    x.save(); x.beginPath(); x.arc(580, 560, 50, 0, 7); x.moveTo(1000, 510); x.rect(80, 510, 920, 760); x.clip(); x.drawImage(im, 0, 90, 1000, 826, 80, 510, 920, 760); x.restore();
    x.fillStyle = '#fff'; x.fillRect(150, 1330, 340, 340); x.drawImage(code, 170, 1350, 300, 300);
    x.textAlign = 'left'; x.fillStyle = '#f6ead4'; x.font = '800 62px Outfit, sans-serif'; ['Scan. Pick.', 'Pre-order.'].forEach((t, i) => x.fillText(t, 540, 1410 + i * 72));
    x.font = '600 36px Outfit, sans-serif'; x.fillStyle = '#e8ba6c'; x.fillText('Tees ₹799 · Kits from ₹1,299', 540, 1560); x.fillStyle = '#cbbfd6'; x.fillText('roamwise.co.in/campus', 540, 1615);
    return c;
  }
  const say = (t) => { $('share-msg').textContent = t; };
  const save = (blob, name) => { const a = el('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 8000); };
  async function insta() {
    say('Making your story picture…');
    try {
      const c = await story(link('')), blob = await new Promise((ok) => c.toBlob(ok, 'image/png')), file = new File([blob], 'fest-story.png', { type: 'image/png' });
      try { await navigator.clipboard.writeText(link('')); } catch (_) { /* the QR and address are on the picture */ }
      if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file] }); say('Tip: add a link sticker in Instagram and paste the link.'); return; } catch (e) { if (e && e.name === 'AbortError') { say(''); return; } } }
      save(blob, 'fest-story.png'); say('Picture saved. Add it to your Instagram story, then paste the link in a link sticker.');
    } catch (_) { say('Could not make the picture. Please copy the link instead.'); }
  }
  async function showQr() {
    try { const c = await qr(link(''), 480), box = $('share-qr'); c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'QR code for ' + link('')); box.replaceChildren(c); box.hidden = false; say('Let a friend scan this from your screen.'); } catch (_) { say('The QR could not load. Please copy the link instead.'); }
  }
  async function copy() { try { await navigator.clipboard.writeText(link('')); say('Link copied.'); } catch (_) { say(link('')); } }

  document.addEventListener('click', (e) => {
    const k = e.target.closest('[data-kit]'), s = e.target.closest('[data-share]');
    if (k) openKit(k.dataset.kit); else if (s) ({ insta, qr: showQr, copy })[s.dataset.share]();
  });
  document.querySelectorAll('[data-wa]').forEach((a) => { a.href = wa(a.dataset.wa); });
  if (sheet) { $('kit-design').onchange = () => { pic(); drawSizes(); }; $('kit-add').onclick = add; sheet.addEventListener('change', () => { $('kit-msg').textContent = ''; }); }
  S.ready.then(() => {
    const ok = F.live && F.designs.some((d) => design(d, 'ct')); $('kits').hidden = !ok; if (!ok) return;
    document.querySelectorAll('[data-kit]').forEach((b) => { b.hidden = !KITS[b.dataset.kit][0].every(([s]) => s === YUGA ? S.find(YUGA) : F.designs.some((d) => design(d, s))); });
    const want = new URLSearchParams(location.search).get('kit'); if (want && KITS[want]) openKit(want);
  });
  window.RWFestShare = { story, link };
})();
