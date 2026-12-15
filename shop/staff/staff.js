/* RoamWise Team Store (shop/STAFF-MERCH.md). The range comes only from POST /shop/staff/catalogue, which the
 * Worker answers for an active team member's Firebase sign-in. Prices, delivery and totals always come from the
 * Worker (/shop/quote, /shop/order with staff: true); this file never sends or computes a price.
 * Server text is written with textContent only. */
(function () {
  'use strict';
  const API = String(window.RW_SHOP_API || 'https://roamwise-api.founder-f53.workers.dev').replace(/\/$/, '');
  const FB = { apiKey: 'AIzaSyDlrtpzpOb1VEmVSd9tHmu7OpmvwWosYsU', authDomain: 'roamwisepro.firebaseapp.com', projectId: 'roamwisepro', appId: '1:299014744987:web:d5c316743e6d7a10904f3e' };
  const ID = /^[a-z0-9-]{1,80}$/;
  const IMG = /^https:\/\/[a-z0-9.-]+\/media\/r2\/shop\/designs\/[a-z0-9-]{2,80}\/[a-z0-9-]+\.(jpg|png)(\?v=[a-z0-9]{1,20})?$/;
  const STATES = ['Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal'];
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const money = (p) => '₹' + Math.round(p / 100).toLocaleString('en-IN');
  const say = (t, bad) => { $('msg').textContent = t || ''; $('msg').classList.toggle('err', !!bad); };

  let token = '', products = [], bag = [], quote = null, open = false, qSeq = 0, qTimer = null;
  /* Remembered on this device only, so the next order is a few taps: size, delivery details, last order. */
  const mem = {
    get(k) { try { return JSON.parse(localStorage.getItem('rwTeam.' + k) || 'null'); } catch (_) { return null; } },
    set(k, v) { try { localStorage.setItem('rwTeam.' + k, JSON.stringify(v)); } catch (_) { /* private mode */ } },
  };
  const SIZE_RE = /\b(XXS|XS|S|M|L|XL|XXL|2XL|3XL|XXXL)\b/i;
  const sizeOf = (label) => { const m = String(label || '').match(SIZE_RE); return m ? m[1].toUpperCase() : ''; };
  /* the variant to show first: the size this person picked last time, else M, else the first */
  function bestVariant(p, want) {
    const vs = (p.variants || []).filter((v) => ID.test(v.id || ''));
    const size = String(want || mem.get('size') || 'M').toUpperCase();
    return vs.find((v) => sizeOf(v.label) === size && /black/i.test(v.label)) || vs.find((v) => sizeOf(v.label) === size) || vs[0] || null;
  }
  let walletT = '';
  try { walletT = new URLSearchParams(location.search).get('wallet') || localStorage.getItem('rwWalletT') || ''; if (walletT) localStorage.setItem('rwWalletT', walletT); } catch (_) { /* private mode */ }

  async function post(path, body) {
    const r = await fetch(API + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { ok: r.ok, status: r.status, data: await r.json().catch(() => ({})) };
  }

  /* ---------- sign-in (same Firebase project and session as the staff portal) ---------- */
  if (!window.firebase) { $('gateMsg').textContent = 'Sign-in could not load. Check your connection and reload.'; return; }
  if (!window.firebase.apps.length) window.firebase.initializeApp(FB);
  const auth = window.firebase.auth();
  $('signIn').addEventListener('click', async () => {
    $('signIn').disabled = true;
    try { await auth.signInWithPopup(new window.firebase.auth.GoogleAuthProvider()); }
    catch (_) { $('gateMsg').textContent = 'Sign-in did not finish. Try again.'; }
    $('signIn').disabled = false;
  });
  auth.onAuthStateChanged(async (u) => {
    $('who').textContent = u ? (u.email || '') : '';
    if (!u) { $('store').hidden = true; $('gate').hidden = false; $('signIn').hidden = false; return; }
    $('signIn').hidden = true; $('gateMsg').textContent = 'Checking your team access…';
    try { token = await u.getIdToken(); } catch (_) { token = ''; }
    const last = mem.get('last');
    const mine = ((last && last.items) || []).map((l) => l.id).filter((id) => /-pz-/.test(id)).slice(0, 6);
    const r = await post('/shop/staff/catalogue', { idToken: token, ...(mine.length ? { mine } : {}) }).catch(() => null);
    if (!r) { $('gateMsg').textContent = 'Could not reach the store. Check your connection and reload.'; return; }
    if (!r.ok) {
      $('gateMsg').textContent = r.status === 403
        ? 'This store is for the RoamWise team. If you joined recently, your access switches on once Mohit activates you in the staff portal.'
        : (r.data.message || 'Could not open the store right now.');
      const out = el('button', 'btn ghost', 'Use another account'); out.type = 'button'; out.addEventListener('click', () => auth.signOut());
      $('gateMsg').after(out);
      return;
    }
    open = !!r.data.checkoutOpen;
    products = (r.data.products || []).filter((p) => p && ID.test(p.id || '') && IMG.test(p.image || '') && Number(p.pricePaise) > 0);
    $('gate').hidden = true; $('store').hidden = false;
    if (r.data.staff && r.data.staff.firstName) $('who').textContent = 'Hi ' + r.data.staff.firstName + ' · ' + (u.email || '');
    prefill(u);
    render();
    reorderOffer();
    studio((r.data.staff && Array.isArray(r.data.staff.titles)) ? r.data.staff.titles : ['Team'], u, (r.data.staff && r.data.staff.firstName) || '');
  });

  /* ---------- range ---------- */
  function render() {
    const grid = $('grid'); grid.replaceChildren();
    $('empty').hidden = products.length > 0;
    for (const p of products) {
      const c = el('article', 'card');
      const img = el('img'); img.src = p.image; img.alt = p.name; img.loading = 'lazy';
      const b = el('div', 'b');
      b.append(el('h3', '', p.name), el('div', 'small', p.description || ''), el('div', 'price', money(p.pricePaise) + ' team price'));
      const size = el('select'); size.setAttribute('aria-label', 'Size or option');
      for (const v of p.variants || []) { if (!ID.test(v.id || '')) continue; const o = el('option', '', v.label || v.id); o.value = v.id; size.append(o); }
      const bv = bestVariant(p); if (bv) size.value = bv.id;
      const qty = el('select'); qty.setAttribute('aria-label', 'Quantity');
      for (let i = 1; i <= Math.max(1, Math.min(3, Number(p.maxQty) || 1)); i++) { const o = el('option', '', String(i)); o.value = String(i); qty.append(o); }
      const add = el('button', 'btn', 'Add'); add.type = 'button';
      add.addEventListener('click', () => { addLine(p, size.value, Number(qty.value)); toBag(); });
      const row = el('div', 'row'); row.append(size, qty);
      b.append(row, add); c.append(img, b); grid.append(c);
    }
  }
  function addLine(p, variant, qty) {
    const v = p.variants.find((x) => x.id === variant); if (!v) return;
    if (sizeOf(v.label)) mem.set('size', sizeOf(v.label));
    const have = bag.find((l) => l.id === p.id && l.variant === variant);
    const max = Math.max(1, Math.min(3, Number(p.maxQty) || 1));
    if (have) have.qty = Math.min(max, have.qty + qty); else bag.push({ id: p.id, variant, qty: Math.min(max, qty) });
    drawBag(); requote();
  }
  function drawBag() {
    $('bag').hidden = bag.length === 0;
    const lines = $('lines'); lines.replaceChildren();
    for (const l of bag) {
      const p = products.find((x) => x.id === l.id) || {}; const v = (p.variants || []).find((x) => x.id === l.variant) || {};
      const row = el('div', 'line'); row.append(el('span', '', l.qty + ' × ' + (p.name || l.id) + ' · ' + (v.label || l.variant)));
      const rm = el('button', '', 'Remove'); rm.type = 'button'; rm.addEventListener('click', () => { bag = bag.filter((x) => x !== l); drawBag(); requote(); });
      row.append(rm); lines.append(row);
    }
    drawPay();
  }

  function toBag() { $('bag').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  /* "Order again": the last order from this device, as long as every item is still in the store */
  function reorderOffer() {
    const last = mem.get('last'), box = $('again'); box.replaceChildren(); box.hidden = true;
    if (!last || !Array.isArray(last.items) || !last.items.length) return;
    const ok = last.items.filter((l) => { const p = products.find((x) => x.id === l.id); return p && p.variants.some((v) => v.id === l.variant); });
    if (ok.length !== last.items.length) return;
    const names = ok.map((l) => { const p = products.find((x) => x.id === l.id), v = p.variants.find((x) => x.id === l.variant); return l.qty + ' × ' + p.name + ' · ' + v.label; });
    const b = el('button', 'btn', 'Order again'); b.type = 'button';
    b.addEventListener('click', () => { bag = []; for (const l of ok) addLine(products.find((x) => x.id === l.id), l.variant, l.qty); toBag(); });
    box.append(el('div', 'small', 'Your last order: ' + names.join(', ')), b); box.hidden = false;
  }

  /* ---------- checkout ---------- */
  const val = (id) => String($(id).value || '').trim();
  function prefill(u) {
    const s = $('f-state'); if (s.options.length < 2) for (const st of STATES) { const o = el('option', '', st); o.value = st; s.append(o); }
    const ship = mem.get('ship') || {};
    for (const k of ['name', 'phone', 'line1', 'line2', 'city', 'state', 'pin']) if (!val('f-' + k) && typeof ship[k] === 'string') $('f-' + k).value = ship[k].slice(0, 160);
    if (!val('f-name') && u.displayName) $('f-name').value = u.displayName;
    if (!val('f-email') && u.email) $('f-email').value = u.email;
    $('f-remember').checked = mem.get('ship') !== false;
  }
  function drawPay() {
    const pay = $('pay'); if (pay.childElementCount) return;
    const opts = [];
    if (open) opts.push(['cashfree', 'Card, UPI or net banking']);
    if (walletT) opts.push(['wallet', 'RoamWise Cash']);
    if (open) opts.push(['upi', 'Our UPI ID (confirmed once it shows in our bank)']);
    if (!opts.length) { pay.append(el('p', 'small', 'Ordering opens soon. To use RoamWise Cash, open your wallet link once on this device.')); return; }
    opts.forEach(([v, label], i) => { const l = el('label'); const r = el('input'); r.type = 'radio'; r.name = 'pm'; r.value = v; r.checked = i === 0; r.addEventListener('change', requote); l.append(r, document.createTextNode(label)); pay.append(l); });
  }
  const method = () => (document.querySelector('input[name="pm"]:checked') || {}).value || '';
  const items = () => bag.map((l) => ({ id: l.id, variant: l.variant, qty: l.qty }));
  function requote() { clearTimeout(qTimer); qTimer = setTimeout(getQuote, 250); }
  async function getQuote() {
    quote = null; $('place').disabled = true;
    if (!bag.length || !/^[1-9]\d{5}$/.test(val('f-pin'))) { $('total').textContent = bag.length ? 'Enter your PIN code' : ''; return; }
    const seq = ++qSeq;
    const r = await post('/shop/quote', { items: items(), pin: val('f-pin'), staff: true, idToken: token }).catch(() => null);
    if (seq !== qSeq) return;
    if (!r || !r.ok) { $('total').textContent = '—'; say((r && r.data.message) || 'Could not price this order right now.', true); return; }
    quote = r.data; say('');
    $('total').textContent = money(quote.totalPaise) + (quote.shippingPaise ? ' incl. ' + money(quote.shippingPaise) + ' delivery' : ' · free delivery');
    $('place').disabled = !method();
  }
  ['f-pin'].forEach((id) => $(id).addEventListener('input', requote));
  $('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!quote) return;
    const m = method(); if (!m) return;
    $('place').disabled = true; say('Creating your order…');
    try { token = await auth.currentUser.getIdToken(); } catch (_) { /* keep the last token */ }
    const r = await post('/shop/order', {
      items: items(), staff: true, idToken: token, method: m, ...(m === 'wallet' ? { wallet: walletT } : {}), expectedAmountPaise: quote.totalPaise,
      customer: { name: val('f-name'), phone: val('f-phone'), email: val('f-email') },
      ship: { line1: val('f-line1'), line2: val('f-line2'), city: val('f-city'), state: val('f-state'), pin: val('f-pin') },
    }).catch(() => null);
    if (!r || !r.ok) { $('place').disabled = false; say((r && r.data.message) || 'Could not create the order. No payment was taken.', true); return; }
    try { localStorage.setItem('rwShopOrder.' + r.data.orderId, r.data.token); } catch (_) { /* private mode */ } // "My orders" on /shop/
    mem.set('last', { items: items(), at: Date.now() });
    mem.set('ship', $('f-remember').checked ? { name: val('f-name'), phone: val('f-phone'), line1: val('f-line1'), line2: val('f-line2'), city: val('f-city'), state: val('f-state'), pin: val('f-pin') } : false);
    bag = []; $('lines').replaceChildren();
    if (r.data.method === 'wallet') { say('Paid with RoamWise Cash. Order ' + r.data.orderId + ' is confirmed; track it under My orders in the shop.'); return; }
    if (r.data.method === 'upi' && r.data.upi) {
      $('upi-amt').textContent = '₹' + r.data.upi.amount; $('upi-id').textContent = r.data.upi.pa; $('upi-ref').textContent = r.data.orderId;
      $('upi-open').href = /^upi:\/\/pay\?/.test(r.data.upi.uri || '') ? r.data.upi.uri : '#';
      $('form').hidden = true; $('upi').hidden = false; return;
    }
    try {
      await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://sdk.cashfree.com/js/v3/cashfree.js'; s.onload = ok; s.onerror = no; document.head.append(s); });
      const cf = window.Cashfree({ mode: r.data.environment === 'production' ? 'production' : 'sandbox' });
      say('Opening secure payment…');
      cf.checkout({ paymentSessionId: r.data.payment_session_id, redirectTarget: '_self' });
    } catch (_) { say('Could not open the payment window. No money was taken for this attempt.', true); }
  });
  /* ---------- "Your own team tee" studio (shop/STAFF-MERCH.md) ----------
   * The print file is drawn here (2700 x 3150 px = 12 x 14 in) from a team design, the buyer's name, a role line the
   * Worker allows for them and an optional photo, then sent to POST /shop/personal (occasion 'team'), which checks the
   * words and photo, prices it at the team price + Rs 100 and keeps it to the team. Photos never leave the device
   * except inside the print file. Canvas text only, no HTML from the page. */
  const ART = [['team-dawn', 'Team at dawn'], ['crew-night', 'Crew at night'], ['team-road', 'Team on the road']];
  /* product: [blank photo, print box x, y, w, h in that photo] (same blanks as the shop's personal studio) */
  const BLANKS = { 'oversized-tee': ['tee-black-front.png', 129, 120, 250, 292], 'classic-tee': ['tee-black-front.png', 129, 120, 250, 292],
    'hoodie': ['hoodie-back.png', 322, 500, 380, 443], 'sweatshirt': ['sweatshirt-back.png', 355, 360, 310, 362] };
  const PW = 2700, PH = 3150;
  const img = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
  const cache = {};
  const load = (src) => (cache[src] = cache[src] || img(src));
  let sArt = ART[0][0], sPhoto = null, fontReady = null;
  function font() {
    if (fontReady) return fontReady;
    fontReady = (window.FontFace ? new FontFace('RWBebas', 'url(/tools/shop-engine/fonts/BebasNeue-Regular.ttf)').load().then((f) => { document.fonts.add(f); }) : Promise.resolve()).catch(() => {});
    return fontReady;
  }
  const F = (px) => px + 'px RWBebas, Impact, "Arial Narrow", sans-serif';
  function fit(ctx, text, max, px) { while (px > 40) { ctx.font = F(px); if (ctx.measureText(text).width <= max) break; px -= 10; } return px; }
  async function drawPrint(ctx) {
    ctx.clearRect(0, 0, PW, PH);
    const art = await load('art/' + sArt + '.png'), logo = await load('/icons/app-icon-source.png');
    const name = String($('s-name').value || '').trim().toUpperCase().slice(0, 22), role = String($('s-role').value || 'Team').toUpperCase();
    const artH = sPhoto ? 2150 : 2350, s = Math.min(2500 / art.width, artH / art.height);
    const aw = art.width * s, ah = art.height * s;
    ctx.drawImage(art, (PW - aw) / 2, 50, aw, ah);
    const y0 = 50 + ah + 70;
    let tx = PW / 2, align = 'center', maxW = 2400;
    if (sPhoto) {
      const r = 330, cx = 520, cy = y0 + r + 10;
      ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
      const k = Math.max(2 * r / sPhoto.width, 2 * r / sPhoto.height);
      ctx.drawImage(sPhoto, cx - sPhoto.width * k / 2, cy - sPhoto.height * k / 2, sPhoto.width * k, sPhoto.height * k); ctx.restore();
      ctx.lineWidth = 22; ctx.strokeStyle = '#e8ba6c'; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
      tx = 960; align = 'left'; maxW = PW - tx - 120;
    }
    ctx.textAlign = align; ctx.textBaseline = 'top';
    let y = y0;
    if (name) { const px = fit(ctx, name, maxW, 300); ctx.fillStyle = '#f6f1e7'; ctx.fillText(name, tx, y); y += px * 1.02; }
    const rp = fit(ctx, role, maxW, name ? 190 : 300); ctx.fillStyle = '#e8ba6c'; ctx.fillText(role, tx, y); y += rp * 1.15;
    const ls = 130; ctx.font = F(120); const url = 'ROAMWISE.CO.IN', uw = ctx.measureText(url).width;
    const lx = align === 'center' ? (PW - ls - 30 - uw) / 2 : tx;
    ctx.save(); ctx.beginPath(); ctx.arc(lx + ls / 2, y + ls / 2, ls / 2, 0, Math.PI * 2); ctx.clip(); ctx.drawImage(logo, lx - 6, y - 6, ls + 12, ls + 12); ctx.restore();
    ctx.textAlign = 'left'; ctx.fillStyle = '#f6f1e7'; ctx.fillText(url, lx + ls + 30, y + 8);
  }
  async function drawMockup(canvas, print) {
    const b = BLANKS[$('s-type').value] || BLANKS['oversized-tee'];
    const blank = await load('/shop/curated-src/_blank/' + b[0]);
    canvas.width = blank.width; canvas.height = blank.height;
    const c = canvas.getContext('2d'); c.drawImage(blank, 0, 0); c.drawImage(print, b[1], b[2], b[3], b[4]);
  }
  let pending = 0;
  async function preview() {
    const n = ++pending;
    await font();
    const pc = document.createElement('canvas'); pc.width = PW; pc.height = PH;
    try { await drawPrint(pc.getContext('2d')); } catch (_) { $('s-msg').textContent = 'The design could not load. Check your connection.'; return null; }
    if (n !== pending) return pc;
    const v = $('s-preview'), c = v.getContext('2d'); c.fillStyle = '#000'; c.fillRect(0, 0, v.width, v.height); c.drawImage(pc, 0, 0, v.width, v.height);
    return pc;
  }
  function studio(titles, u, first) {
    const box = $('s-designs'); if (box.childElementCount) return;
    for (const [k, label] of ART) {
      const b = el('button'); b.type = 'button'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(k === sArt)); b.title = label;
      const i = el('img'); i.src = 'art/' + k + '-thumb.jpg'; i.alt = label; b.append(i);
      b.addEventListener('click', () => { sArt = k; box.querySelectorAll('button').forEach((x) => x.setAttribute('aria-checked', String(x === b))); preview(); });
      box.append(b);
    }
    for (const t of titles) { const o = el('option', '', t); o.value = t; $('s-role').append(o); }
    if (!$('s-name').value) $('s-name').value = String(first || (u.displayName || '').split(' ')[0] || '').slice(0, 22);
    const lastRole = mem.get('role'); if (lastRole && titles.includes(lastRole)) $('s-role').value = lastRole;
    const lastArt = mem.get('art'); if (lastArt && ART.some((a) => a[0] === lastArt)) { sArt = lastArt; box.querySelectorAll('button').forEach((x, i) => x.setAttribute('aria-checked', String(ART[i][0] === sArt))); }
    for (const z of ['S', 'M', 'L', 'XL', 'XXL']) { const o = el('option', '', 'Size ' + z); o.value = z; $('s-size').append(o); }
    $('s-size').value = String(mem.get('size') || 'M');
    $('s-photo').addEventListener('change', async () => {
      const f = $('s-photo').files && $('s-photo').files[0];
      if (!f) { sPhoto = null; preview(); return; }
      if (f.size > 15 * 1024 * 1024) { $('s-msg').textContent = 'That photo is too large. Try one under 15 MB.'; return; }
      const url = URL.createObjectURL(f);
      try { sPhoto = await img(url); } catch (_) { sPhoto = null; $('s-msg').textContent = 'That photo could not be read. Try a JPEG or PNG.'; }
      preview();
    });
    ['s-name', 's-role', 's-type'].forEach((id) => $(id).addEventListener('input', preview));
    $('s-add').addEventListener('click', addTeamTee);
    preview();
  }
  const blobOf = (c, type, q) => new Promise((ok) => c.toBlob(ok, type, q));
  async function addTeamTee() {
    const msg = $('s-msg');
    if (!String($('s-name').value || '').trim() && !$('s-role').value) { msg.textContent = 'Add your name or pick a role line.'; return; }
    if (sPhoto && !$('s-rights').checked) { msg.textContent = 'Please tick the box to confirm the photo and name are yours to use.'; return; }
    $('s-add').disabled = true; msg.textContent = 'Making your print file…';
    try {
      const pc = await preview(); if (!pc) throw new Error('The design could not load.');
      const mc = document.createElement('canvas'); await drawMockup(mc, pc);
      const kc = document.createElement('canvas'); kc.width = 549; kc.height = 640; const kx = kc.getContext('2d'); kx.fillStyle = '#111'; kx.fillRect(0, 0, kc.width, kc.height); kx.drawImage(pc, 0, 0, kc.width, kc.height);
      try { token = await auth.currentUser.getIdToken(); } catch (_) { /* keep the last token */ }
      const name = String($('s-name').value || '').trim().slice(0, 22), role = $('s-role').value;
      const fd = new FormData();
      fd.append('type', $('s-type').value); fd.append('occasion', 'team'); fd.append('idToken', token); fd.append('role', role);
      fd.append('title', ('RoamWise ' + role + (name ? ' · ' + name : '')).slice(0, 60)); fd.append('text', [name, role, ART.find((a) => a[0] === sArt)[1]].filter(Boolean).join(' · '));
      fd.append('rights', 'yes');
      fd.append('print', await blobOf(pc, 'image/png'), 'print.png'); fd.append('mockup', await blobOf(mc, 'image/jpeg', 0.86), 'mockup.jpg'); fd.append('check', await blobOf(kc, 'image/jpeg', 0.8), 'check.jpg');
      const r = await fetch(API + '/shop/personal', { method: 'POST', body: fd }).catch(() => null);
      const j = r ? await r.json().catch(() => ({})) : {};
      if (!r || !r.ok || !j.product) throw new Error(j.message || 'Could not save your design. Please try again.');
      const p = j.product;
      if (!Array.isArray(p.variants)) p.variants = [];
      if (!ID.test(p.id || '') || !(Number(p.pricePaise) > 0)) throw new Error('Could not save your design. Please try again.');
      products.unshift(p); render();
      mem.set('role', role); mem.set('art', sArt);
      const v = bestVariant(p, $('s-size').value);
      if (v) { addLine(p, v.id, 1); toBag(); }
      msg.textContent = (j.notice ? j.notice + ' ' : '') + 'Your team tee is in your bag at ' + money(p.pricePaise) + (v ? ' (' + v.label + ')' : '') + '. Fill in delivery below and place the order.';
    } catch (e) { msg.textContent = (e && e.message) || 'Could not save your design. Please try again.'; }
    $('s-add').disabled = false;
  }
})();
