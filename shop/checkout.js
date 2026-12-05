/* RoamWise shop checkout (30 Nov 2026): the bag becomes an order in one sheet.
 * - Returning buyers: delivery details saved on this device (opt-in), so checkout is one tap: the total is
 *   quoted as soon as the bag opens and the button reads "Pay ₹X securely".
 * - Every field is checked live (name, mobile, email, address, PIN, city, state) before anything is sent.
 * - Prices, delivery and totals always come from the Worker (/shop/quote, /shop/order); this file never
 *   sends or computes a price. Cashfree (UPI, cards, net banking), our UPI ID with a QR, or wallet credit.
 * - When checkout is closed or the Worker is unreachable, the same sheet offers a prefilled WhatsApp order.
 * Server text is written with textContent only. */
(function () {
  'use strict';
  const root = document.getElementById('buy');
  if (!root || !window.RWShop) return;
  const S = window.RWShop;
  const API = String(window.RW_SHOP_API || 'https://roamwise-api.founder-f53.workers.dev').replace(/\/$/, '');
  const WA = '919987379730';
  const $ = (id) => document.getElementById(id);
  const form = $('buy-form');
  const ORDER_RE = /^RWS-[A-HJKMNP-Z2-9]{10}$/;
  const STATES = ['Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal'];
  const RULES = {
    'buy-name': [/^[\p{L}\p{M} .'-]{2,80}$/u, 'Your name in letters.'],
    'buy-phone': [(v) => /^(\+?91|0)?[6-9]\d{9}$/.test(v.replace(/[\s()-]/g, '')), 'A 10-digit Indian mobile number.'],
    'buy-email': [/^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,24}$/i, 'An email like name@example.com.'],
    'buy-line1': [(v) => v.length >= 5 && /\p{L}/u.test(v) && !/https?:|www\./i.test(v), 'House number, street and area.'],
    'buy-line2': [(v) => !v || !/https?:|www\./i.test(v), 'No links, please.'],
    'buy-pin': [/^[1-9]\d{5}$/, '6-digit PIN code.'],
    'buy-city': [/^[\p{L}\p{M} .'()-]{2,60}$/u, 'Town or city in letters.'],
    'buy-state': [(v) => STATES.includes(v), 'Choose your state.'],
  };
  let quote = null, qTimer = null, qSeq = 0;
  let walletT = new URLSearchParams(location.search).get('wallet') || '';
  try { if (walletT) localStorage.setItem('rwWalletT', walletT); else walletT = localStorage.getItem('rwWalletT') || ''; } catch (_) { /* private mode */ }
  let walletPaise = 0;
  /* Offers: a discount code (checked on the server) and member price (a signed-in RoamWise account). */
  let idToken = '';
  const codeVal = () => String(($('buy-code') || {}).value || '').trim().toUpperCase();
  const payMethod = () => (form.querySelector('input[name="payMethod"]:checked') || {}).value || 'cashfree';
  const coinsOn = () => !!($('buy-coins') && $('buy-coins').checked && !$('buy-coins-l').hidden);
  const offer = () => ({ ...(codeVal() ? { code: codeVal() } : {}), ...(idToken ? { idToken } : {}),
    ...(coinsOn() ? { useCoins: true, ...(walletT ? { wallet: walletT } : {}), method: payMethod() } : {}) });
  const FB = { apiKey: 'AIzaSyDlrtpzpOb1VEmVSd9tHmu7OpmvwWosYsU', authDomain: 'roamwisepro.firebaseapp.com', projectId: 'roamwisepro', appId: '1:299014744987:web:d5c316743e6d7a10904f3e' };
  async function memberSignIn() {
    const b = $('buy-member'); b.disabled = true; b.textContent = 'Opening sign-in…';
    try {
      if (!window.firebase) { await loadScript('/vendor/firebase/10.14.1/firebase-app-compat.js'); await loadScript('/vendor/firebase/10.14.1/firebase-auth-compat.js'); }
      if (!window.firebase.apps.length) window.firebase.initializeApp(FB);
      const auth = window.firebase.auth();
      const user = auth.currentUser || (await auth.signInWithPopup(new window.firebase.auth.GoogleAuthProvider())).user;
      idToken = await user.getIdToken();
      if ($('buy-coins-l')) $('buy-coins-l').hidden = false;
      b.textContent = '✓ Signed in as ' + (user.email || 'member') + ' · checking member price…';
      schedule(0);
    } catch (_) { b.disabled = false; b.textContent = 'Sign-in did not finish. Try again for member price'; }
  }

  const money = (p) => '₹' + (p / 100).toLocaleString('en-IN', { minimumFractionDigits: p % 100 ? 2 : 0, maximumFractionDigits: 2 });
  const say = (id, t) => { $(id).textContent = t; };
  async function api(path, opt) { const r = await fetch(API + path, opt); return { ok: r.ok, status: r.status, data: await r.json().catch(() => ({})) }; }
  const post = (path, body) => api(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const store = {
    set(k, v) { try { localStorage.setItem(k, v); } catch (_) { /* private mode */ } },
    get(k) { try { return localStorage.getItem(k); } catch (_) { return null; } },
    del(k) { try { localStorage.removeItem(k); } catch (_) { /* private mode */ } },
  };
  const val = (id) => ($(id).value || '').trim();

  const sel = $('buy-state');
  sel.append(new Option('Choose…', ''), ...STATES.map((s) => new Option(s, s)));

  /* ---------- field checks ---------- */
  function check(id, quiet) {
    const el = $(id), [rule, msg] = RULES[id], v = val(id);
    const ok = typeof rule === 'function' ? rule(v) : rule.test(v);
    if (!quiet) {
      el.setAttribute('aria-invalid', ok ? 'false' : 'true');
      const box = el.closest('label'); let e = box.querySelector('.err');
      if (!ok) { if (!e) { e = document.createElement('span'); e.className = 'err'; e.setAttribute('role', 'alert'); box.append(e); } e.textContent = msg; } else if (e) e.remove();
    }
    return ok;
  }
  const allOk = (quiet) => Object.keys(RULES).map((id) => check(id, quiet)).every(Boolean);
  Object.keys(RULES).forEach((id) => {
    $(id).addEventListener('blur', () => { if (val(id) || id !== 'buy-line2') check(id); });
    $(id).addEventListener('input', () => { if ($(id).getAttribute('aria-invalid') === 'true') check(id); schedule(); });
    $(id).addEventListener('change', schedule);
  });

  /* ---------- saved buyer (one-tap checkout next time) ---------- */
  const FIELDS = { name: 'buy-name', phone: 'buy-phone', email: 'buy-email', line1: 'buy-line1', line2: 'buy-line2', pin: 'buy-pin', city: 'buy-city', state: 'buy-state' };
  function loadSaved() {
    let b = null; try { b = JSON.parse(store.get('rwShopBuyer') || 'null'); } catch (_) { b = null; }
    if (!b || typeof b !== 'object') return false;
    Object.entries(FIELDS).forEach(([k, id]) => { if (typeof b[k] === 'string' && !val(id)) $(id).value = b[k].slice(0, 120); });
    if (!allOk(true)) return false;
    say('buy-saved-text', 'Deliver to ' + val('buy-name') + ', ' + val('buy-line1') + ', ' + val('buy-city') + ' ' + val('buy-pin'));
    $('buy-saved').hidden = false; $('buy-fields').hidden = true;
    return true;
  }
  $('buy-change').addEventListener('click', () => { $('buy-fields').hidden = false; $('buy-saved').hidden = true; $('buy-name').focus(); });

  /* ---------- bag lines ---------- */
  function render() {
    const lines = S.bag.get(), ul = $('buy-lines'); ul.replaceChildren();
    lines.forEach((l, i) => {
      const p = S.find(l.id); if (!p) return;
      const v = p.variants.find((x) => x.id === l.variant) || { label: '' };
      const li = document.createElement('li');
      const img = document.createElement('img'); img.src = p.image; img.alt = ''; img.width = 64; img.height = 76;
      const t = document.createElement('div'); const b = document.createElement('b'); b.textContent = p.title;
      const sm = document.createElement('small'); sm.textContent = p.type + (v.label && v.label !== 'Standard' ? ' · ' + v.label : '') + ' · ' + l.qty + ' × ' + S.money(p.pricePaise);
      t.append(b, sm);
      const rm = document.createElement('button'); rm.type = 'button'; rm.className = 'rm'; rm.textContent = 'Remove'; rm.setAttribute('aria-label', 'Remove ' + p.title);
      rm.addEventListener('click', () => { S.bag.remove(i); });
      li.append(img, t, rm); ul.append(li);
    });
    const empty = !lines.length;
    $('buy-empty').hidden = !empty; $('buy-title').textContent = empty ? 'Your bag' : 'Checkout';
    if (empty) { form.hidden = true; $('buy-closed').hidden = true; return; }
    if (!S.isOpen()) { showClosed(lines); return; }
    $('buy-closed').hidden = true; form.hidden = false;
    schedule(0);
  }
  function showClosed(lines) {
    form.hidden = true;
    const box = $('buy-closed'); box.hidden = false; box.replaceChildren();
    const p = document.createElement('p'); p.textContent = 'Online payment is not available right now, so no payment can be taken here. Send your order on WhatsApp and we will confirm the total and delivery first.';
    const items = lines.map((l) => { const x = S.find(l.id); const v = x && x.variants.find((y) => y.id === l.variant); return x ? '• ' + x.full + (v && v.label !== 'Standard' ? ' (' + v.label + ')' : '') + ' × ' + l.qty : ''; }).filter(Boolean);
    const a = document.createElement('a'); a.className = 'btn gold'; a.target = '_blank'; a.rel = 'noopener noreferrer';
    a.href = 'https://wa.me/' + WA + '?text=' + encodeURIComponent('Namaste RoamWise! I would like to order:\n' + items.join('\n') + '\nMy delivery PIN code is ');
    a.textContent = 'Order on WhatsApp';
    box.append(p, a);
  }

  if ($('buy-code')) $('buy-code').addEventListener('input', () => schedule(600));
  if ($('buy-coins')) { $('buy-coins').addEventListener('change', () => schedule(0)); if (walletT) $('buy-coins-l').hidden = false; }
  form.addEventListener('change', (e) => { if (e.target && e.target.name === 'payMethod' && coinsOn()) schedule(0); });
  if ($('buy-member')) $('buy-member').addEventListener('click', memberSignIn);
  { const c = new URLSearchParams(location.search).get('code'); if (c && $('buy-code')) $('buy-code').value = c.slice(0, 24).toUpperCase(); } // ?code= from the banner

  /* ---------- live quote ---------- */
  const cart = () => S.bag.get().map((l) => ({ id: l.id, variant: l.variant, qty: l.qty }));
  function resetQuote(msg) {
    quote = null; $('buy-methods').hidden = true;
    $('buy-pay').disabled = true; $('buy-pay').textContent = msg || 'Enter delivery details';
  }
  function schedule(ms) { clearTimeout(qTimer); qTimer = setTimeout(getQuote, ms == null ? 450 : ms); }
  async function getQuote() {
    if (form.hidden || !S.bag.get().length) return;
    if (!check('buy-pin', true)) { resetQuote(); say('buy-summary', ''); return; }
    const seq = ++qSeq;
    say('buy-summary', 'Checking delivery to ' + val('buy-pin') + '…');
    const r = await post('/shop/quote', { items: cart(), pin: val('buy-pin'), ...offer() }).catch(() => null);
    if (seq !== qSeq) return;
    if (!r) { resetQuote('Try again'); say('buy-summary', 'Could not reach checkout. Check your connection or order on WhatsApp.'); return; }
    if (!r.ok) { resetQuote('Check your bag'); say('buy-summary', r.data.message || 'Could not price this order.'); return; }
    quote = r.data;
    say('buy-summary', 'Items ' + money(quote.subtotalPaise) + (quote.discountPaise ? ' − ' + money(quote.discountPaise) + ' (' + ((quote.discount || {}).label || 'discount') + ')' : '') + (quote.coinsPaise ? ' − ' + money(quote.coinsPaise) + ' Coins' : '') + ' + delivery ' + (quote.shippingPaise ? money(quote.shippingPaise) : 'free') + ' = ' + money(quote.totalPaise));
    if ($('buy-coins-bal')) say('buy-coins-bal', quote.coinsPaise ? '(−' + money(quote.coinsPaise) + ' on this card / UPI order)' : (quote.coinsNote || ''));
    say('buy-offer-note', quote.codeError ? quote.codeError : quote.discountPaise ? '✓ You save ' + money(quote.discountPaise) + '. Some items have a smaller discount so we can keep making them.' : idToken ? 'No member price on this account yet. Codes and bulk price (10+ items) still apply.' : 'Ordering 10+ items? Bulk price is automatic: 10+ items 10% off, 25+ 15%, 50+ 20%.');
    let first = true;
    form.querySelectorAll('input[name="payMethod"]').forEach((radio) => {
      const open = radio.value === 'wallet' ? walletPaise >= quote.totalPaise && quote.totalPaise % 100 === 0 : !!(quote.methods || {})[radio.value];
      radio.closest('label').hidden = !open; radio.disabled = !open; if (open && first && !form.querySelector('input[name="payMethod"]:checked:not(:disabled)')) radio.checked = true;
      if (open) first = false;
    });
    if (first) { resetQuote('Order on WhatsApp'); say('buy-summary', 'Online payment is not available right now. Please order on WhatsApp.'); showClosed(S.bag.get()); return; }
    $('buy-methods').hidden = false;
    const ready = allOk(true);
    $('buy-pay').disabled = false;
    $('buy-pay').textContent = ready ? 'Pay ' + money(quote.totalPaise) + ' securely' : 'Continue · ' + money(quote.totalPaise);
  }

  /* ---------- place order and pay ---------- */
  function loadScript(src) {
    return new Promise((ok, no) => { const el = document.createElement('script'); el.src = src; el.onload = ok; el.onerror = () => no(new Error('load ' + src)); document.head.append(el); });
  }
  function showUpi(d) {
    say('buy-upi-amount', '₹' + d.upi.amount); say('buy-upi-id', d.upi.pa); say('buy-upi-ref', d.orderId);
    $('buy-upi-open').href = d.upi.uri;
    $('buy-upi-wa').href = 'https://wa.me/' + WA + '?text=' + encodeURIComponent('Hello RoamWise, I paid ₹' + d.upi.amount + ' by UPI for order ' + d.orderId + '. UTR: ');
    $('buy-upi').hidden = false; form.hidden = true;
    loadScript('/vendor/qrcodejs/1.0.0/qrcode.min.js').then(() => { $('buy-upi-qr').replaceChildren(); new window.QRCode($('buy-upi-qr'), { text: d.upi.uri, width: 180, height: 180 }); }).catch(() => { /* the Open UPI app button still works */ });
    say('buy-status', STATUS.awaiting_upi_payment);
  }
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!allOk(false)) {
      $('buy-fields').hidden = false; $('buy-saved').hidden = true;
      const bad = form.querySelector('[aria-invalid="true"]'); if (bad) bad.focus();
      say('buy-status', 'Please fix the highlighted details.'); return;
    }
    if (!quote) { await getQuote(); if (!quote) return; }
    const method = (form.querySelector('input[name="payMethod"]:checked') || {}).value;
    if (!method) return;
    if ($('buy-remember').checked) store.set('rwShopBuyer', JSON.stringify(Object.fromEntries(Object.entries(FIELDS).map(([k, id]) => [k, val(id)]))));
    else store.del('rwShopBuyer');
    $('buy-pay').disabled = true; say('buy-status', 'Creating your order…');
    const r = await post('/shop/order', {
      items: cart(),
      customer: { name: val('buy-name'), phone: val('buy-phone'), email: val('buy-email') },
      ship: { line1: val('buy-line1'), line2: val('buy-line2'), city: val('buy-city'), state: val('buy-state'), pin: val('buy-pin') },
      method, ...(method === 'wallet' ? { wallet: walletT } : {}), ...offer(), expectedAmountPaise: quote.totalPaise,
    }).catch(() => null);
    $('buy-pay').disabled = false;
    if (!r || !r.ok) { say('buy-status', (r && r.data.message) || 'Could not create the order. No payment was taken.'); return; }
    store.set('rwShopOrder.' + r.data.orderId, r.data.token);
    if (r.data.method === 'upi') { S.bag.clear(); showUpi(r.data); return; }
    if (r.data.method === 'wallet') { S.bag.clear(); form.hidden = true; showStatus(r.data.orderId, 0); return; }
    try {
      await loadScript('https://sdk.cashfree.com/js/v3/cashfree.js');
      const cf = window.Cashfree({ mode: r.data.environment === 'production' ? 'production' : 'sandbox' });
      say('buy-status', 'Opening secure payment…');
      cf.checkout({ paymentSessionId: r.data.payment_session_id, redirectTarget: '_self' });
    } catch (_) {
      say('buy-status', 'Could not open the payment window. No money was taken for this attempt. Try again or pay by UPI.');
    }
  });

  /* ---------- order status after returning from payment ---------- */
  const STATUS = {
    paid: '✓ Payment received. Your order is confirmed. Track it any time under 📦 My orders at the top of the shop.',
    refunded_to_wallet: 'This order was refunded. Check your email for details.',
    awaiting_payment: 'We have not received confirmation of your payment yet. If money left your account, do not pay again; message us with your order ID.',
    awaiting_upi_payment: 'Waiting for your UPI payment to be verified in our bank record. This is not instant. Do not pay twice.',
    payment_setup_failed: 'The payment could not be started and no money was taken. Please try again.',
  };
  async function showStatus(id, tries) {
    const token = store.get('rwShopOrder.' + id);
    root.hidden = false; document.body.style.overflow = 'hidden';
    $('buy-title').textContent = 'Your order';
    if (!token) { say('buy-status', 'Order ' + id + '. We cannot show its status in this browser. Message us on WhatsApp with this order ID.'); return; }
    const r = await api('/shop/order/' + id + '/status', { headers: { Authorization: 'Bearer ' + token } }).catch(() => null);
    if (!r || !r.ok) { say('buy-status', 'Order ' + id + ': ' + ((r && r.data.message) || 'we could not check this order right now.')); return; }
    if (r.data.status === 'paid') S.bag.clear();
    say('buy-status', 'Order ' + id + ' · ' + money(r.data.totalPaise) + '. ' + (STATUS[r.data.status] || 'Status: ' + r.data.status));
    if (r.data.status === 'awaiting_payment' && tries > 0) setTimeout(() => showStatus(id, tries - 1), 3000);
  }

  /* ---------- My orders (5 Dec 2026): every order placed on this device, with live progress ---------- */
  const STAGES = [['confirmed', 'Confirmed'], ['printing', 'Being printed'], ['shipped', 'Shipped'], ['delivered', 'Delivered']];
  function orderRow(d) {
    const li = document.createElement('li'); li.className = 'order-row';
    const b = document.createElement('b'); b.textContent = d.orderId + ' · ' + money(d.totalPaise); li.append(b);
    const p = document.createElement('div');
    p.textContent = (d.items || []).map((x) => x.qty + ' × ' + x.name + (x.variant ? ' (' + x.variant + ')' : '')).join(', ');
    li.append(p);
    if (d.status === 'paid') {
      const at = Math.max(0, STAGES.findIndex(([k]) => k === d.stage));
      const steps = document.createElement('div'); steps.className = 'order-steps';
      STAGES.forEach((_, n) => { const s2 = document.createElement('span'); if (n <= at) s2.className = 'on'; steps.append(s2); });
      const lab = document.createElement('small'); lab.textContent = STAGES[at][1] + (d.createdAt ? ' · ordered ' + new Date(d.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
      li.append(steps, lab);
      if (d.awb || d.trackingUrl) {
        const t = document.createElement(d.trackingUrl ? 'a' : 'small');
        t.textContent = ' Tracking: ' + (d.courier ? d.courier + ' ' : '') + (d.awb || 'open');
        if (d.trackingUrl) { t.href = d.trackingUrl; t.target = '_blank'; t.rel = 'noopener'; }
        li.append(document.createElement('br'), t);
      }
    } else {
      const st = document.createElement('small'); st.textContent = STATUS[d.status] || ('Status: ' + d.status); li.append(st);
    }
    return li;
  }
  async function signedInToken() {
    if (idToken) return idToken;
    try { const u = window.firebase && window.firebase.apps.length && window.firebase.auth().currentUser; if (u) idToken = await u.getIdToken(); } catch (_) { /* not signed in */ }
    return idToken;
  }
  async function showOrders() {
    const ids = [];
    try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith('rwShopOrder.') && ORDER_RE.test(k.slice(12))) ids.push(k.slice(12)); } } catch (_) { /* private mode */ }
    root.hidden = false; document.body.style.overflow = 'hidden';
    form.hidden = true; $('buy-empty').hidden = true; $('buy-upi').hidden = true;
    $('buy-title').textContent = 'My orders';
    const ul = $('buy-lines'); ul.replaceChildren();
    say('buy-status', 'Loading your orders…');
    const found = new Map();
    const fromDevice = await Promise.all(ids.map((id) => api('/shop/order/' + id + '/status', { headers: { Authorization: 'Bearer ' + store.get('rwShopOrder.' + id) } }).catch(() => null)));
    fromDevice.forEach((r) => { if (r && r.ok && r.data.status !== 'payment_setup_failed') found.set(r.data.orderId, r.data); });
    const tok = await signedInToken();
    if (tok) {
      const r = await api('/shop/orders/mine', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken: tok }) }).catch(() => null);
      if (r && r.ok) (r.data.orders || []).forEach((d) => found.set(d.orderId, d));
    }
    const list = [...found.values()].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    list.forEach((d) => ul.append(orderRow(d)));
    /* Find an order placed elsewhere: order number + mobile, or sign in */
    const li = document.createElement('li'); li.className = 'order-row';
    const h = document.createElement('b'); h.textContent = list.length ? 'Looking for another order?' : 'Find your order';
    const fid = document.createElement('input'); fid.placeholder = 'Order number (RWS-…)'; fid.maxLength = 14; fid.autocapitalize = 'characters';
    const fph = document.createElement('input'); fph.placeholder = 'Mobile used for the order'; fph.type = 'tel'; fph.inputMode = 'tel'; fph.maxLength = 16;
    const go = document.createElement('button'); go.type = 'button'; go.className = 'btn'; go.textContent = 'Find order';
    const msg = document.createElement('small');
    go.addEventListener('click', async () => {
      go.disabled = true; msg.textContent = 'Looking…';
      const r = await api('/shop/orders/mine', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ orderId: fid.value.trim().toUpperCase(), phone: fph.value }) }).catch(() => null);
      go.disabled = false;
      if (r && r.ok && r.data.orders && r.data.orders[0]) { msg.textContent = ''; li.before(orderRow(r.data.orders[0])); }
      else msg.textContent = (r && r.data && r.data.message) || 'Could not look that up right now.';
    });
    li.append(h, fid, fph, go, msg);
    if (!tok) {
      const si = document.createElement('button'); si.type = 'button'; si.className = 'link'; si.textContent = 'Or sign in with Google to see every order on your account';
      si.addEventListener('click', async () => {
        try {
          if (!window.firebase) { await loadScript('/vendor/firebase/10.14.1/firebase-app-compat.js'); await loadScript('/vendor/firebase/10.14.1/firebase-auth-compat.js'); }
          if (!window.firebase.apps.length) window.firebase.initializeApp(FB);
          const auth = window.firebase.auth();
          const u = auth.currentUser || (await auth.signInWithPopup(new window.firebase.auth.GoogleAuthProvider())).user;
          idToken = await u.getIdToken(); showOrders();
        } catch (_) { msg.textContent = 'Sign-in did not finish.'; }
      });
      li.append(document.createElement('br'), si);
    }
    ul.append(li);
    say('buy-status', list.length ? 'Made on demand: usually printed and shipped in 3–5 working days. You get the tracking link by email.' : 'No orders found on this device yet.');
  }
  const ob = $('orders-open'); if (ob) ob.addEventListener('click', showOrders);

  window.addEventListener('rw-bag', () => { if (!root.hidden) render(); });
  window.addEventListener('rw-bag-open', () => { say('buy-status', ''); $('buy-title').textContent = 'Your bag'; form.hidden = false; $('buy-upi').hidden = true; loadSaved(); render(); });
  S.ready.then(() => {
    const back = new URLSearchParams(location.search).get('order_id');
    if (back && ORDER_RE.test(back)) { form.hidden = true; $('buy-lines').replaceChildren(); showStatus(back, 10); }
    if (walletT) api('/wallet?t=' + encodeURIComponent(walletT)).then((w) => {
      if (!w.ok) return;
      walletPaise = (w.data.wallet.balance || 0) * 100;
      say('buy-wallet-label', 'RoamWise wallet credit (' + money(walletPaise) + ' available)');
    }).catch(() => { /* wallet is optional */ });
  });
})();
