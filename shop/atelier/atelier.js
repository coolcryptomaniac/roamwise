/* RoamWise Atelier page: pieces from the Worker (prices and numbers left are live), request-to-buy form,
 * certificate check. Drawn with textContent only; nothing is bought here. */
(function () {
  'use strict';
  const API = 'https://roamwise-api.founder-f53.workers.dev';
  const $ = (id) => document.getElementById(id);
  const el = (t, c, txt) => { const e = document.createElement(t); if (c) e.className = c; if (txt != null) e.textContent = txt; return e; };
  const inr = (r) => {
    if (r >= 1e7) { const c = r / 1e7; return '₹' + (Number.isInteger(c) ? c : c.toFixed(2)) + ' crore'; }
    return '₹' + Number(r).toLocaleString('en-IN');
  };
  const TIERS = [['limited', 'Limited', 'Small numbered runs · ₹3,000 to ₹1 lakh'], ['reserve', 'Reserve', 'Five or fewer · ₹1 lakh to ₹5 lakh'],
    ['luxury', 'Luxury', 'One or two, with the hills themselves · above ₹5 lakh'], ['patron', 'Patron', 'One of one']];
  const words = ['', 'one', 'two', 'three', 'four', 'five'];
  let current = null;

  function list(title, items) { const f = document.createDocumentFragment(); if (!items || !items.length) return f; f.append(el('h4', '', title)); const ul = el('ul'); items.forEach((t) => ul.append(el('li', '', t))); f.append(ul); return f; }
  function card(p, i) {
    const a = el('article', 'piece'), art = el('div', 'art'), body = el('div');
    art.style.backgroundImage = 'url("' + p.image + '")'; art.setAttribute('role', 'img'); art.setAttribute('aria-label', p.title + ' artwork preview');
    art.addEventListener('contextmenu', (e) => e.preventDefault()); art.addEventListener('dragstart', (e) => e.preventDefault());
    body.append(el('p', 'no', 'N° ' + String(i).padStart(2, '0')), el('h3', '', p.title), el('p', 'sub', p.sub), el('p', 'line', p.line));
    body.append(list('What you receive', p.includes), list('With this piece', p.perks), list('And, in Kumaon', p.experiences));
    if (p.note) body.append(el('p', 'note', p.note));
    const buy = el('div', 'buy'), left = el('div'), pr = el('div', 'price');
    if (p.left) {
      pr.textContent = inr(p.price);
      pr.append(el('small', '', p.nextPrice ? 'The next one will be ' + inr(p.nextPrice) : p.edition === 1 ? 'The only one' : 'Price for this number'));
    } else pr.textContent = 'Placed';
    left.append(pr);
    if (p.edition <= 25) { const d = el('div', 'dots'); d.setAttribute('aria-hidden', 'true'); for (let k = 0; k < p.edition; k++) d.append(el('i', k < p.sold ? 's' : '')); left.append(d); }
    left.append(el('p', 'left', p.left ? (p.edition === 1 ? 'One exists. It is available.' : p.left + ' of ' + p.edition + ' remain') : 'All ' + (words[p.edition] || p.edition) + ' placed. This artwork is retired.'));
    const b = el('button', 'cta', p.left ? 'Request to buy' : 'Retired'); b.type = 'button'; b.disabled = !p.left;
    b.addEventListener('click', () => open(p));
    buy.append(left, b); body.append(buy); a.append(art, body); return a;
  }
  function draw(pieces) {
    const root = $('pieces'); root.replaceChildren(); let n = 0;
    for (const [key, name, sub] of TIERS) {
      const ps = pieces.filter((p) => p.tier === key); if (!ps.length) continue;
      const s = el('section', 'tier'), h = el('div', 'tier-h'); h.append(el('h2', '', name), el('span', '', sub)); s.append(h);
      ps.forEach((p) => s.append(card(p, ++n))); root.append(s);
    }
  }
  function open(p) {
    current = p; $('req-h').textContent = p.title; $('req-sub').textContent = p.sub + ' · ' + inr(p.price) + (p.edition > 1 ? ' · number ' + (p.sold + 1) + ' of ' + p.edition : ' · one of one');
    $('req-out').textContent = ''; $('req-send').disabled = false; $('req').showModal();
  }
  $('req-x').addEventListener('click', () => $('req').close());
  $('req-form').addEventListener('submit', async (e) => {
    e.preventDefault(); if (!current) return;
    const f = new FormData($('req-form')), out = $('req-out'), body = { piece: current.id };
    for (const k of ['name', 'phone', 'email', 'city', 'note']) body[k] = String(f.get(k) || '').trim();
    if (body.phone.replace(/\D/g, '').length < 10 && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(body.email)) { out.textContent = 'Please add a mobile number or an email so we can reach you.'; return; }
    $('req-send').disabled = true; out.textContent = 'Sending…';
    try {
      const r = await fetch(API + '/shop/atelier/request', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      out.textContent = d.message || (r.ok ? 'Thank you. We will be in touch.' : 'That did not go through. Please try again.');
      if (!r.ok) $('req-send').disabled = false; else $('req-form').reset();
    } catch (_) { out.textContent = 'No connection. Please try again.'; $('req-send').disabled = false; }
  });
  $('verify-form').addEventListener('submit', async (e) => {
    e.preventDefault(); const out = $('verify-out'), c = $('verify-in').value.trim(); if (!c) return;
    out.className = ''; out.textContent = 'Checking…';
    try {
      const d = await (await fetch(API + '/shop/atelier/verify?c=' + encodeURIComponent(c))).json();
      if (d.genuine) { out.className = 'ok'; out.textContent = 'Genuine. ' + d.piece + ' · ' + d.sub + ', number ' + d.number + ' of ' + d.edition + ', issued ' + d.issued + (d.city ? ', ' + d.city : '') + '.'; }
      else { out.className = 'no'; out.textContent = 'This number is not in our record. It is not a RoamWise Atelier certificate.'; }
    } catch (_) { out.textContent = 'Could not check just now. Please try again.'; }
  });
  fetch(API + '/shop/atelier/pieces').then((r) => r.json()).then((d) => draw(d.pieces || [])).catch(() => { $('pieces').replaceChildren(el('p', 'loading', 'The Atelier could not be opened just now. Please try again in a moment.')); });
})();
