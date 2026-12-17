/* RoamWise Atelier page: pieces from the Worker (prices and numbers left are live), request-to-buy form,
 * certificate check, and the trails (earn a piece instead of buying it). Drawn with textContent only; nothing is bought here. */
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
    body.append(el('p', 'only', 'Atelier artwork · not on any shop product'));
    body.append(list('What you receive', p.includes), list('With this piece', p.perks), list('And, in Kumaon', p.experiences));
    if (p.note) body.append(el('p', 'note', p.note));
    if (p.fingerprint) { const fp = el('p', 'fp'); fp.append(el('span', '', 'Master painting · SHA-256 '), el('code', '', p.fingerprint.slice(0, 16) + '…' + p.fingerprint.slice(-8))); fp.title = p.fingerprint; body.append(fp); }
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
  /* Trails: earn a limited piece instead of buying it. */
  const TRACKS = [['traveller', 'For travellers'], ['creator', 'For creators'], ['partner', 'For hosts and partners']];
  let trail = null, stage = 'start';
  function trailCard(q) {
    const a = el('article', 'trail'), art = el('div', 'trail-art'), body = el('div');
    if (q.image) art.style.backgroundImage = 'url("' + q.image + '")';
    art.setAttribute('role', 'img'); art.setAttribute('aria-label', q.pieceTitle);
    body.append(el('h4', '', q.title), el('p', 'line', q.line), el('p', 'prize', 'Earns: ' + q.pieceTitle + (q.worth ? ' · ' + inr(q.worth) + ' to buy today' : '')));
    const ol = el('ol'); q.steps.forEach((t) => ol.append(el('li', '', t))); body.append(ol);
    (q.rules || []).forEach((t) => body.append(el('p', 'rule', t)));
    const d = el('div', 'dots'); d.setAttribute('aria-hidden', 'true'); for (let k = 0; k < q.slots; k++) d.append(el('i', k < q.earned ? 's' : '')); body.append(d);
    body.append(el('p', 'left', q.left ? q.left + ' of ' + q.slots + ' places left · ' + q.days + ' days from the day you start' + (q.walking ? ' · ' + q.walking + ' on this trail now' : '') : 'Every place on this trail has been earned.'));
    const row = el('div', 'trail-cta'), b1 = el('button', 'cta', 'Start this trail'), b2 = el('button', 'cta ghost', 'I have finished');
    b1.type = b2.type = 'button'; b1.disabled = b2.disabled = !q.left;
    b1.addEventListener('click', () => openTrail(q, 'start')); b2.addEventListener('click', () => openTrail(q, 'claim'));
    row.append(b1, b2); body.append(row); a.append(art, body); return a;
  }
  function drawTrails(quests, roll) {
    const root = $('trails'); root.replaceChildren();
    for (const [key, name] of TRACKS) {
      const qs = quests.filter((q) => q.track === key); if (!qs.length) continue;
      root.append(el('h3', 'track', name)); qs.forEach((q) => root.append(trailCard(q)));
    }
    if (!quests.length) $('earn').hidden = true;
    if (roll && roll.length) {
      const ul = $('roll-list'); ul.replaceChildren();
      roll.forEach((r) => ul.append(el('li', '', r.name + (r.city ? ', ' + r.city : '') + ' · ' + r.trail + ' · ' + r.piece + ' ' + r.number + '/' + r.edition)));
      $('roll').hidden = false;
    }
  }
  function openTrail(q, st) {
    trail = q; stage = st; const claim = st === 'claim';
    $('trail-eyebrow').textContent = claim ? 'Send your proof' : 'Start this trail'; $('trail-h').textContent = q.title; $('trail-sub').textContent = 'Earns ' + q.pieceTitle;
    $('trail-proof-l').hidden = !claim; $('trail-send').textContent = claim ? 'Send my proof' : 'Start the trail';
    $('trail-fine').textContent = claim ? 'Mohit checks every milestone by hand and writes to you within a week.' : 'Free to start. Use the same mobile or email when you send your proof.';
    $('trail-out').textContent = ''; $('trail-send').disabled = false; $('trail').showModal();
  }
  $('trail-x').addEventListener('click', () => $('trail').close());
  $('trail-form').addEventListener('submit', async (e) => {
    e.preventDefault(); if (!trail) return;
    const f = new FormData($('trail-form')), out = $('trail-out'), body = { quest: trail.id, stage };
    for (const k of ['name', 'phone', 'email', 'city', 'handle', 'invitedBy', 'proof']) body[k] = String(f.get(k) || '').trim();
    if (body.phone.replace(/\D/g, '').length < 10 && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(body.email)) { out.textContent = 'Please add a mobile number or an email so we can reach you.'; return; }
    if (stage === 'claim' && body.proof.length < 20) { out.textContent = 'Please add the order numbers and links that show each milestone.'; return; }
    $('trail-send').disabled = true; out.textContent = 'Sending…';
    try {
      const r = await fetch(API + '/shop/atelier/quest', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      out.textContent = d.message || (r.ok ? 'Thank you.' : 'That did not go through. Please try again.');
      if (!r.ok) $('trail-send').disabled = false; else $('trail-form').reset();
      if (r.ok && (d.code || d.desk)) {
        const box = el('div', 'trail-kit');
        if (d.code) { box.append(el('p', 'klabel', 'Your code to share'), el('p', 'kit-code', d.code), el('p', 'fine', 'Friends get ' + d.friendPct + '% off, once each. Every order on it counts for you.')); }
        if (d.desk) { const a = el('a', 'cta', 'Open my progress'); a.href = d.desk; box.append(el('p', 'klabel', 'Your private progress link'), a, el('p', 'fine', 'Bookmark it or send it to yourself. It is the only way back to your progress.')); }
        out.after(box);
      }
    } catch (_) { out.textContent = 'No connection. Please try again.'; $('trail-send').disabled = false; }
  });
  function drawDiffer(rows) {
    if (!rows || !rows.length) return; const tb = $('differ-rows'); tb.replaceChildren();
    rows.forEach(([k, shop, atelier]) => { const tr = el('tr'), th = el('th', '', k); th.scope = 'row'; tr.append(th, el('td', '', shop), el('td', '', atelier)); tb.append(tr); });
  }
  /* A walker's private progress link: /shop/atelier/?trail=<id>.<signature> */
  function bar(label, done, target, money) {
    const w = el('div', 'prog'), fmt = (v) => (money ? inr(v) : String(v));
    w.append(el('p', 'klabel', label), el('p', 'prog-n', fmt(Math.min(done, target)) + ' of ' + fmt(target) + (done >= target ? ' · done' : '')));
    const tr = el('div', 'prog-t'), fill = el('i'); fill.style.width = Math.min(100, Math.round(done / target * 100)) + '%'; tr.append(fill); w.append(tr); return w;
  }
  const mine = new URLSearchParams(location.search).get('trail') || '';
  if (/^[0-9a-f]{16}\..+/.test(mine)) {
    const i = mine.indexOf('.');
    fetch(API + '/shop/atelier/trail?w=' + mine.slice(0, i) + '&t=' + encodeURIComponent(mine.slice(i + 1))).then((r) => r.json()).then((d) => {
      const box = $('my-trail'), p = d.progress;
      if (!p) { box.append(el('p', 'note', d.message || 'This progress link is not valid.')); box.hidden = false; return; }
      box.append(el('p', 'eyebrow', 'Your trail'), el('h3', '', p.trail), el('p', 'left', (p.name ? p.name + ' · ' : '') + 'started ' + p.startedOn + ' · ' + (p.daysLeft ? p.daysLeft + ' days left' : 'the window has closed')));
      if (p.spend) box.append(bar('Your shop orders', p.spend.done, p.spend.target, true));
      if (p.friends) box.append(bar('Friends who ordered with your code', p.friends.done, p.friends.target, false));
      if (p.code) { box.append(el('p', 'klabel', 'Your code to share'), el('p', 'kit-code', p.code), el('p', 'fine', 'Friends get ' + p.friendPct + '% off, once each.')); }
      const ol = el('ol'); p.steps.forEach((t) => ol.append(el('li', '', t))); box.append(el('p', 'klabel', 'Every milestone'), ol, el('p', 'fine', 'Orders are counted automatically within a few minutes of payment. Reels, stays and trip stories are shown as proof when you finish.'));
      box.hidden = false;
    }).catch(() => {});
  }
  fetch(API + '/shop/atelier/pieces').then((r) => r.json()).then((d) => { draw(d.pieces || []); drawDiffer(d.difference); drawTrails(d.quests || [], d.roll || []); }).catch(() => { $('pieces').replaceChildren(el('p', 'loading', 'The Atelier could not be opened just now. Please try again in a moment.')); });
})();
