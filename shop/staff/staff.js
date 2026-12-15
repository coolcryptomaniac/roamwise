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
    const r = await post('/shop/staff/catalogue', { idToken: token }).catch(() => null);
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
      const qty = el('select'); qty.setAttribute('aria-label', 'Quantity');
      for (let i = 1; i <= Math.max(1, Math.min(3, Number(p.maxQty) || 1)); i++) { const o = el('option', '', String(i)); o.value = String(i); qty.append(o); }
      const add = el('button', 'btn', 'Add'); add.type = 'button';
      add.addEventListener('click', () => { addLine(p, size.value, Number(qty.value)); });
      const row = el('div', 'row'); row.append(size, qty);
      b.append(row, add); c.append(img, b); grid.append(c);
    }
  }
  function addLine(p, variant, qty) {
    if (!p.variants.some((v) => v.id === variant)) return;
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

  /* ---------- checkout ---------- */
  const val = (id) => String($(id).value || '').trim();
  function prefill(u) {
    const s = $('f-state'); if (s.options.length < 2) for (const st of STATES) { const o = el('option', '', st); o.value = st; s.append(o); }
    if (!val('f-name') && u.displayName) $('f-name').value = u.displayName;
    if (!val('f-email') && u.email) $('f-email').value = u.email;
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
})();
