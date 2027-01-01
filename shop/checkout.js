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
  /* Shop referral link (?via=<slug>, 15 Dec 2026): remembered on this device for 30 days and sent with the order so
   * the Worker can tag the sale. It never changes the price; the Worker ignores a slug that is not a live referrer. */
  const VIA_KEY = 'rwShopVia', VIA_DAYS = 30;
  try {
    const v = String(new URLSearchParams(location.search).get('via') || '').trim().toLowerCase();
    if (/^[a-z0-9][a-z0-9-]{2,39}$/.test(v)) localStorage.setItem(VIA_KEY, JSON.stringify({ v, until: Date.now() + VIA_DAYS * 86400000 }));
  } catch (_) { /* private mode */ }
  const viaNow = () => { try { const o = JSON.parse(localStorage.getItem(VIA_KEY) || 'null'); return o && o.until > Date.now() ? o.v : ''; } catch (_) { return ''; } };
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
  const offer = () => ({ ...(codeVal() ? { code: codeVal(), ...(check('buy-phone', true) ? { phone: val('buy-phone') } : {}), ...(check('buy-email', true) ? { email: val('buy-email') } : {}) } : {}), ...(idToken ? { idToken } : {}),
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

  /* ---------- PIN autofill (10 Dec 2026): Flipkart / Amazon style, a valid PIN fills Town/city and State.
   * Only empty fields (or ones we filled for an earlier PIN) are touched, so a buyer's own typing always wins. */
  const pinFilled = new Set(); let pinSeq = 0;
  async function pinFill() {
    if (!check('buy-pin', true)) return;
    const pin = val('buy-pin'), seq = ++pinSeq;
    const r = await api('/shop/pin/' + pin).catch(() => null);
    if (seq !== pinSeq || !r || !r.ok || val('buy-pin') !== pin) return;
    const put = (id, v) => { if (!v || (val(id) && !pinFilled.has(id))) return; $(id).value = v; pinFilled.add(id); check(id); };
    put('buy-city', String(r.data.city || '').slice(0, 60));
    if (STATES.includes(r.data.state)) put('buy-state', r.data.state);
    schedule(0);
  }
  $('buy-pin').addEventListener('input', () => { if (/^\d{6}$/.test(val('buy-pin'))) pinFill(); });
  ['buy-city', 'buy-state'].forEach((id) => $(id).addEventListener('input', () => pinFilled.delete(id)));

  /* ---------- saved addresses (5 Dec 2026): up to 5 on this device, one tap to switch ---------- */
  const FIELDS = { name: 'buy-name', phone: 'buy-phone', email: 'buy-email', line1: 'buy-line1', line2: 'buy-line2', pin: 'buy-pin', city: 'buy-city', state: 'buy-state' };
  const ADDR_KEY = 'rwShopAddrs';
  function addrs() {
    let list = null; try { list = JSON.parse(store.get(ADDR_KEY) || 'null'); } catch (_) { list = null; }
    if (!Array.isArray(list)) { // one-time move of the single saved buyer from before
      let b = null; try { b = JSON.parse(store.get('rwShopBuyer') || 'null'); } catch (_) { b = null; }
      list = b && typeof b === 'object' ? [b] : [];
    }
    return list.filter((x) => x && typeof x === 'object' && typeof x.line1 === 'string').slice(0, 5);
  }
  const addrKey = (x) => (String(x.line1 || '') + '|' + String(x.pin || '')).toLowerCase().replace(/\s+/g, ' ');
  function saveAddr(cur) {
    const list = addrs().filter((x) => addrKey(x) !== addrKey(cur));
    store.set(ADDR_KEY, JSON.stringify([cur, ...list].slice(0, 5))); store.del('rwShopBuyer');
  }
  function fill(b) { Object.entries(FIELDS).forEach(([k, id]) => { $(id).value = typeof b[k] === 'string' ? b[k].slice(0, 120) : ''; }); }
  function loadSaved() {
    const list = addrs();
    if (!list.length) return false;
    if (!val('buy-line1')) fill(list[0]);
    if (!allOk(true)) { $('buy-saved').hidden = true; $('buy-fields').hidden = false; return false; }
    const box = $('buy-saved-text'); box.replaceChildren();
    const h = document.createElement('b'); h.textContent = 'Deliver to'; box.append(h);
    list.forEach((x, i) => {
      const lab = document.createElement('label'); lab.className = 'addr';
      const r = document.createElement('input'); r.type = 'radio'; r.name = 'savedAddr'; r.checked = addrKey(x) === addrKey({ line1: val('buy-line1'), pin: val('buy-pin') }) || (i === 0 && !box.querySelector('input:checked'));
      r.addEventListener('change', () => { fill(x); schedule(0); });
      const t = document.createElement('span'); t.textContent = x.name + ' · ' + x.line1 + (x.line2 ? ', ' + x.line2 : '') + ', ' + x.city + ' ' + x.pin + ' · ' + x.phone;
      const del = document.createElement('button'); del.type = 'button'; del.className = 'link small'; del.textContent = 'Remove';
      del.addEventListener('click', (e) => { e.preventDefault(); store.set(ADDR_KEY, JSON.stringify(addrs().filter((y) => addrKey(y) !== addrKey(x)))); Object.values(FIELDS).forEach((id) => { $(id).value = ''; }); if (!loadSaved()) { $('buy-fields').hidden = false; $('buy-saved').hidden = true; } schedule(0); });
      lab.append(r, t, del); box.append(lab);
    });
    $('buy-saved').hidden = false; $('buy-fields').hidden = true;
    return true;
  }
  $('buy-change').textContent = '+ Add a new address';
  $('buy-change').addEventListener('click', () => { Object.values(FIELDS).forEach((id) => { if (!['buy-name', 'buy-phone', 'buy-email'].includes(id)) $(id).value = ''; }); $('buy-fields').hidden = false; $('buy-saved').hidden = true; $('buy-line1').focus(); resetQuote(); });

  /* ---------- bag lines ---------- */
  function render() {
    if ($('buy-orders') && !$('buy-orders').hidden) return; // an order / My orders view is open
    const lines = S.bag.get(), ul = $('buy-lines'); ul.replaceChildren();
    lines.forEach((l, i) => {
      const p = S.find(l.id); if (!p) return;
      const v = p.variants.find((x) => x.id === l.variant) || { label: '' };
      const li = document.createElement('li');
      const img = document.createElement('img'); img.src = p.image; img.alt = ''; img.width = 64; img.height = 76;
      const t = document.createElement('div'); const b = document.createElement('b'); b.textContent = p.title;
      const sm = document.createElement('small'); sm.textContent = p.type + (v.label && v.label !== 'Standard' ? ' · ' + v.label : '') + ' · ' + l.qty + ' × ' + S.money(S.unit ? S.unit(p) : p.pricePaise);
      t.append(b, sm);
      const rm = document.createElement('button'); rm.type = 'button'; rm.className = 'rm'; rm.textContent = 'Remove'; rm.setAttribute('aria-label', 'Remove ' + p.title);
      rm.addEventListener('click', () => { S.bag.remove(i); });
      li.append(img, t, rm); ul.append(li);
    });
    const empty = !lines.length;
    /* Myntra / Flipkart style: free-delivery progress and one-tap coupon */
    let fb = $('buy-freebar');
    if (!fb) { fb = document.createElement('div'); fb.id = 'buy-freebar'; fb.className = 'freebar'; $('buy-lines').before(fb); }
    const sub = lines.reduce((n, l) => { const p = S.find(l.id); return n + (p ? p.pricePaise * l.qty : 0); }, 0), FREE = 100000;
    fb.hidden = empty; fb.replaceChildren();
    if (!empty) {
      const t = document.createElement('span'); t.textContent = sub >= FREE ? '🎉 You get FREE delivery!' : '🚚 Add ' + money(FREE - sub) + ' more for FREE delivery';
      const bar = document.createElement('i'); const fill = document.createElement('b'); fill.style.width = Math.min(100, Math.round(sub / FREE * 100)) + '%'; bar.append(fill);
      fb.append(t, bar);
      if (!codeVal() && $('buy-code')) {
        const chip = document.createElement('button'); chip.type = 'button'; chip.className = 'coupon-chip'; chip.textContent = '🏷 Tap to apply ROAMWISE10 · 10% off';
        chip.addEventListener('click', () => { $('buy-code').value = 'ROAMWISE10'; chip.remove(); schedule(0); });
        fb.append(chip);
      }
    }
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
  { const c = new URLSearchParams(location.search).get('code') || (window.RW_SHOP_ONLY || {}).code; if (c && $('buy-code')) $('buy-code').value = c.slice(0, 24).toUpperCase(); } // ?code= from the banner

  /* ---------- live quote ---------- */
  const cart = () => S.bag.get().map((l) => ({ id: l.id, variant: l.variant, qty: l.qty }));
  function resetQuote(msg) {
    quote = null; $('buy-methods').hidden = true;
    if ($('buy-eta')) say('buy-eta', '');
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
    /* 17 Dec 2026: the arrival date and any festival it beats, right above the pay button (same promise as the product sheet) */
    if ($('buy-eta')) {
      const eta = S.arrivalWindow && !S.bag.get().some((l) => /^book/i.test((S.find(l.id) || {}).type || '')) ? S.arrivalWindow(new Date()) : null;
      say('buy-eta', eta ? '🚚 Arrives ' + eta.label + (eta.festival ? ' · ' + eta.festival : '') : '');
    }
    if ($('buy-coins-bal')) say('buy-coins-bal', quote.coinsPaise ? '(−' + money(quote.coinsPaise) + ' on this card / UPI order)' : (quote.coinsNote || ''));
    say('buy-offer-note', quote.codeError ? quote.codeError : quote.discountPaise && (quote.discount || {}).kind === 'campus' ? '✓ Fest discount applied: you save ' + money(quote.discountPaise) + ' (' + Math.floor(quote.discountPaise / quote.subtotalPaise * 100) + '% off).' : quote.discountPaise ? '✓ You save ' + money(quote.discountPaise) + '. Some items have a smaller discount so we can keep making them.' : idToken ? 'No member price on this account yet. Codes and bulk price (10+ items) still apply.' : 'Ordering 10+ items? Bulk price is automatic: 10+ items 10% off, 25+ 15%, 50+ 20%.');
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
    if ($('buy-remember').checked) saveAddr(Object.fromEntries(Object.entries(FIELDS).map(([k, id]) => [k, val(id)])));
    $('buy-pay').disabled = true; say('buy-status', 'Creating your order…');
    const r = await post('/shop/order', {
      items: cart(),
      customer: { name: val('buy-name'), phone: val('buy-phone'), email: val('buy-email') },
      ship: { line1: val('buy-line1'), line2: val('buy-line2'), city: val('buy-city'), state: val('buy-state'), pin: val('buy-pin') },
      method, ...(method === 'wallet' ? { wallet: walletT } : {}), ...offer(), ...(viaNow() ? { via: viaNow() } : {}), ...((window.RW_SHOP_ONLY || {}).page ? { page: window.RW_SHOP_ONLY.page } : {}), expectedAmountPaise: quote.totalPaise,
    }).catch(() => null);
    $('buy-pay').disabled = false;
    if (!r || !r.ok) { say('buy-status', (r && r.data.message) || 'Could not create the order. No payment was taken.'); return; }
    store.set('rwShopOrder.' + r.data.orderId, r.data.token);
    if (r.data.method === 'upi') { S.bag.clear(); showUpi(r.data); return; }
    if (r.data.method === 'wallet') { S.bag.clear(); showStatus(r.data.orderId, 0); return; }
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
    paid: 'Payment received. Your order is confirmed.',
    refunded_to_wallet: 'This order was refunded. The money goes back to the way you paid (usually 5 to 7 working days).',
    awaiting_payment: 'We have not received confirmation of your payment yet. If money left your account, do not pay again; it usually confirms within minutes.',
    awaiting_upi_payment: 'Waiting for your UPI payment to be verified in our bank record. This is not instant. Do not pay twice.',
    payment_setup_failed: 'The payment could not be started and no money was taken. Please try again.',
  };
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const day = (iso) => iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '';
  const panel = () => { let p = $('buy-orders'); if (!p) { p = el('div', 'orders-panel'); p.id = 'buy-orders'; $('buy-lines').after(p); } return p; };
  function openSheet(title) {
    root.hidden = false; document.body.style.overflow = 'hidden';
    form.hidden = true; $('buy-empty').hidden = true; $('buy-upi').hidden = true; $('buy-closed').hidden = true;
    $('buy-lines').replaceChildren(); $('buy-lines').hidden = true; say('buy-status', '');
    $('buy-title').textContent = title; const p = panel(); p.hidden = false; p.replaceChildren(); return p;
  }
  function confetti(host) {
    if (!window.matchMedia || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const box = el('div', 'confetti'); box.setAttribute('aria-hidden', 'true');
    const colors = ['#E8BA6C', '#E5484D', '#8B5CF6', '#4ADE80', '#F2EEF7'];
    for (let i = 0; i < 46; i++) { const c = el('i'); c.style.left = (Math.random() * 100) + '%'; c.style.background = colors[i % colors.length]; c.style.animationDelay = (Math.random() * 0.6) + 's'; c.style.transform = 'rotate(' + Math.round(Math.random() * 360) + 'deg)'; box.append(c); }
    host.append(box); setTimeout(() => box.remove(), 4200);
  }

  /* One order as a card: photos, progress with dates, courier, invoice, totals, buy again. */
  const STAGES = [['confirmed', 'Confirmed', 'paidAt'], ['printing', 'Printing', 'printingAt'], ['shipped', 'Shipped', 'shippedAt'], ['delivered', 'Delivered', 'deliveredAt']];
  const PILL = { confirmed: 'Confirmed', printing: 'Being printed', shipped: 'On the way', delivered: 'Delivered', refunded: 'Refunded', unpaid: 'Payment pending' };
  function orderCard(d) {
    const card = el('article', 'ocard');
    const head = el('div', 'ocard-head');
    const left = el('div'); left.append(el('small', 'muted', 'Order ' + d.orderId), el('b', '', d.createdAt ? 'Placed ' + new Date(d.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : ''));
    head.append(left, el('span', 'pill ' + (d.stage || 'unpaid'), PILL[d.stage] || 'Status: ' + d.status));
    card.append(head);
    const items = el('ul', 'oitems');
    (d.items || []).forEach((x) => {
      const li = el('li');
      const img = el('img'); img.alt = ''; img.width = 72; img.height = 86; img.loading = 'lazy';
      if (x.image) img.src = x.image; else img.className = 'noimg';
      const t = el('div'); t.append(el('b', '', String(x.name || '').split(' · ')[0]), el('small', '', [String(x.name || '').split(' · ')[1], x.variant, 'Qty ' + x.qty].filter(Boolean).join(' · ')));
      li.append(img, t, el('span', 'oprice', x.unitPaise ? money(x.unitPaise * x.qty) : ''));
      items.append(li);
    });
    card.append(items);
    if (d.status === 'paid') {
      const at = Math.max(0, STAGES.findIndex(([k]) => k === d.stage));
      const tl = el('ol', 'otime');
      STAGES.forEach(([, label, key], n) => { const li = el('li', n < at ? 'done' : n === at ? 'now' : ''); li.append(el('span', 'dot'), el('b', '', label), el('small', '', day(d[key]) || (n === 0 ? day(d.paidAt || d.createdAt) : n > at ? (n === 1 ? '1–2 days' : n === 2 ? '3–5 days' : '5–9 days') : ''))); tl.append(li); });
      card.append(tl);
      const note = { confirmed: 'We are sending it to print. You get an email at every step.', printing: 'Your piece is being printed just for you. Usually ships in 2–4 working days.', shipped: 'It is on its way!', delivered: 'Delivered. Enjoy it, and tag @mohucool when you wear it!' }[d.stage];
      if (note) card.append(el('p', 'onote', note));
      if (d.awb || d.trackingUrl) {
        const tr = el('div', 'otrack');
        tr.append(el('span', '', '🚚 ' + (d.courier || 'Courier') + (d.awb ? ' · AWB ' + d.awb : '')));
        if (d.trackingUrl) { const a = el('a', 'btn small gold', 'Track package'); a.href = d.trackingUrl; a.target = '_blank'; a.rel = 'noopener'; tr.append(a); }
        card.append(tr);
      }
    } else card.append(el('p', 'onote', STATUS[d.status] || ''));
    const tot = el('dl', 'otot');
    const row = (k, v) => { tot.append(el('dt', '', k), el('dd', '', v)); };
    if (d.subtotalPaise) row('Items', money(d.subtotalPaise));
    if (d.discountPaise) row('Discount', '−' + money(d.discountPaise));
    if (d.coinsPaise) row('Coins', '−' + money(d.coinsPaise));
    if (d.subtotalPaise) row('Delivery', d.shippingPaise ? money(d.shippingPaise) : 'Free');
    row('Total paid', money(d.totalPaise)); tot.lastChild.previousSibling.className = tot.lastChild.className = 'grand';
    card.append(tot);
    const acts = el('div', 'oacts');
    if (d.invoiceUrl) { const a = el('a', 'btn ghost small', '🧾 Invoice'); a.href = d.invoiceUrl; a.target = '_blank'; a.rel = 'noopener'; acts.append(a); }
    if (d.creditNoteUrl) { const a = el('a', 'btn ghost small', 'Credit note'); a.href = d.creditNoteUrl; a.target = '_blank'; a.rel = 'noopener'; acts.append(a); }
    const again = (d.items || []).filter((x) => x.id && S.find(x.id));
    if (again.length) { const b = el('button', 'btn ghost small', '↻ Buy again'); b.type = 'button'; b.addEventListener('click', () => { again.forEach((x) => { const p = S.find(x.id); const v = p.variants.find((y) => y.label === x.variant) || p.variants[0]; S.bag.add(x.id, v.id, x.qty); }); S.openBag(); }); acts.append(b); }
    const help = el('a', 'btn ghost small', 'Help'); help.href = 'https://wa.me/' + WA + '?text=' + encodeURIComponent('Namaste RoamWise, about my order ' + d.orderId + ': '); help.target = '_blank'; help.rel = 'noopener'; acts.append(help);
    card.append(acts);
    return card;
  }

  async function showStatus(id, tries) {
    const token = store.get('rwShopOrder.' + id);
    const p = openSheet('Your order');
    if (!token) { p.append(el('p', 'onote', 'Order ' + id + '. Open 📦 My orders and find it with the order number and your mobile.')); return; }
    if (tries >= 10) p.append(el('p', 'muted', 'Confirming your payment…'));
    const r = await api('/shop/order/' + id + '/status', { headers: { Authorization: 'Bearer ' + token } }).catch(() => null);
    if (!r || !r.ok) { p.replaceChildren(el('p', 'onote', 'Order ' + id + ': ' + ((r && r.data.message) || 'we could not check this order right now. Try 📦 My orders in a minute.'))); return; }
    if (r.data.status === 'awaiting_payment' && tries > 0) { setTimeout(() => showStatus(id, tries - 1), 3000); return; }
    p.replaceChildren();
    if (r.data.status === 'paid') {
      S.bag.clear();
      const hero = el('div', 'thanks');
      hero.append(el('div', 'tick', '✓'), el('h3', '', 'Order confirmed! 🎉'), el('p', '', 'Thank you for supporting a small brand from Almora. Your piece is printed just for you, and we email you at every step: printing, shipped (with tracking) and delivered.'));
      p.append(hero); confetti(root.querySelector('.sheet-card'));
      try { history.replaceState(null, '', location.pathname); } catch (_) { /* keep the URL */ }
    }
    p.append(orderCard(r.data));
    const more = el('div', 'oacts center');
    const shop = el('button', 'btn gold', 'Continue shopping'); shop.type = 'button'; shop.addEventListener('click', () => { root.hidden = true; document.body.style.overflow = ''; });
    const all = el('button', 'btn ghost', '📦 All my orders'); all.type = 'button'; all.addEventListener('click', showOrders);
    more.append(shop, all); p.append(more);
  }

  /* ---------- My orders: this device's orders + the signed-in account's, newest first ---------- */
  async function signedInToken() {
    if (idToken) return idToken;
    try { const u = window.firebase && window.firebase.apps.length && window.firebase.auth().currentUser; if (u) idToken = await u.getIdToken(); } catch (_) { /* not signed in */ }
    return idToken;
  }
  async function showOrders() {
    const ids = [];
    try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith('rwShopOrder.') && ORDER_RE.test(k.slice(12))) ids.push(k.slice(12)); } } catch (_) { /* private mode */ }
    const p = openSheet('My orders');
    const loading = el('div', 'oskel'); loading.append(el('i'), el('i')); p.append(loading);
    const found = new Map();
    const fromDevice = await Promise.all(ids.map((id) => api('/shop/order/' + id + '/status', { headers: { Authorization: 'Bearer ' + store.get('rwShopOrder.' + id) } }).catch(() => null)));
    fromDevice.forEach((r) => { if (r && r.ok && r.data.status !== 'payment_setup_failed') found.set(r.data.orderId, r.data); });
    const tok = await signedInToken();
    if (tok) {
      const r = await api('/shop/orders/mine', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken: tok }) }).catch(() => null);
      if (r && r.ok) (r.data.orders || []).forEach((d) => found.set(d.orderId, d));
    }
    const list = [...found.values()].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    loading.remove();
    if (!list.length) p.append(el('p', 'onote', 'No orders on this device yet. Placed one elsewhere? Find it below.'));
    const wrap = el('div', 'olist'); list.forEach((d) => wrap.append(orderCard(d))); p.append(wrap);
    /* find an order placed elsewhere: order number + mobile, or sign in */
    const find = el('form', 'ofind'); find.noValidate = true;
    find.append(el('b', '', list.length ? 'Looking for another order?' : 'Find your order'));
    const fid = el('input'); fid.placeholder = 'Order number (RWS-…)'; fid.maxLength = 14; fid.autocapitalize = 'characters'; fid.setAttribute('aria-label', 'Order number');
    const fph = el('input'); fph.placeholder = 'Mobile used for the order'; fph.type = 'tel'; fph.inputMode = 'tel'; fph.maxLength = 16; fph.setAttribute('aria-label', 'Mobile number');
    const go = el('button', 'btn gold', 'Find order'); go.type = 'submit';
    const msg = el('small', 'muted');
    const row = el('div', 'ofind-row'); row.append(fid, fph, go);
    find.append(row, msg);
    find.addEventListener('submit', async (e) => {
      e.preventDefault(); go.disabled = true; msg.textContent = 'Looking…';
      const r = await api('/shop/orders/mine', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ orderId: fid.value.trim().toUpperCase(), phone: fph.value }) }).catch(() => null);
      go.disabled = false;
      if (r && r.ok && r.data.orders && r.data.orders[0]) { msg.textContent = ''; wrap.prepend(orderCard(r.data.orders[0])); }
      else msg.textContent = (r && r.data && r.data.message) || 'Could not look that up right now.';
    });
    if (!tok) {
      const si = el('button', 'link', 'Sign in with Google to see every order on your account'); si.type = 'button';
      si.addEventListener('click', async () => {
        try {
          if (!window.firebase) { await loadScript('/vendor/firebase/10.14.1/firebase-app-compat.js'); await loadScript('/vendor/firebase/10.14.1/firebase-auth-compat.js'); }
          if (!window.firebase.apps.length) window.firebase.initializeApp(FB);
          const auth = window.firebase.auth();
          const u = auth.currentUser || (await auth.signInWithPopup(new window.firebase.auth.GoogleAuthProvider())).user;
          idToken = await u.getIdToken(); showOrders();
        } catch (_) { msg.textContent = 'Sign-in did not finish.'; }
      });
      find.append(si);
    }
    p.append(find, el('p', 'tiny', 'Made on demand: usually printed and shipped in 3–5 working days. We email you the tracking link.'));
  }
  const ob = $('orders-open'); if (ob) ob.addEventListener('click', showOrders);

  window.addEventListener('rw-bag', () => { if (!root.hidden) render(); });
  window.addEventListener('rw-bag-open', () => { say('buy-status', ''); $('buy-title').textContent = 'Your bag'; if ($('buy-orders')) $('buy-orders').hidden = true; $('buy-lines').hidden = false; form.hidden = false; $('buy-upi').hidden = true; loadSaved(); render(); });
  S.ready.then(() => {
    const back = new URLSearchParams(location.search).get('order_id');
    if (back && ORDER_RE.test(back)) showStatus(back, 10);
    if (walletT) api('/wallet?t=' + encodeURIComponent(walletT)).then((w) => {
      if (!w.ok) return;
      walletPaise = (w.data.wallet.balance || 0) * 100;
      say('buy-wallet-label', 'RoamWise wallet credit (' + money(walletPaise) + ' available)');
    }).catch(() => { /* wallet is optional */ });
  });
})();
