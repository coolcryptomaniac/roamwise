/* Campus page extras (1 Jan 2027, evening): countdown, "which fest person are you" quiz, group-price calculator, jump-bar
 * highlight and small motion. Display only: it reads prices from the tables already on the page and never sets one.
 * Orders, prices and discounts stay with /shop/*.js and the Worker. Text goes in with textContent only. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id), el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  const rs = (n) => '₹' + n.toLocaleString('en-IN'), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const live = !window.RW_FEST || window.RW_FEST.live;
  document.documentElement.classList.add('fx');

  /* ---------- countdown: first to the pre-order day, then to the first fest night ---------- */
  (function () {
    const box = $('c-clock'); if (!box || !live) return;
    const ORDER = Date.parse('2027-01-08T23:59:59+05:30'), FEST = Date.parse('2027-01-21T00:00:00+05:30'), two = (n) => (n < 10 ? '0' : '') + n;
    let t = 0;
    function draw() {
      const now = Date.now(), at = now < ORDER ? ORDER : FEST, left = Math.floor((at - now) / 1000);
      if (left <= 0) { clearInterval(t); box.hidden = true; return; }
      $('c-clock-t').textContent = at === ORDER ? 'Order in time for the fest' : 'First fest night in';
      $('c-d').textContent = Math.floor(left / 86400); $('c-h').textContent = two(Math.floor(left / 3600) % 24); $('c-m').textContent = two(Math.floor(left / 60) % 60); $('c-s').textContent = two(left % 60);
      box.hidden = false;
    }
    draw(); t = setInterval(draw, 1000);
  })();

  /* ---------- quiz: three taps, one design ---------- */
  (function () {
    const box = $('vibe'); if (!box) return; if (!live) { box.hidden = true; return; }
    const Q = [
      ['It is 1 am. Where are you?', [['front', '🎤 Front row'], ['dance', '🪩 Dance floor'], ['food', '🥟 Food stalls']]],
      ['Your fest superpower?', [['nosleep', '⚡ Never sleeps'], ['late', '⏰ Always late'], ['wing', '🫂 Brings the whole wing']]],
      ['The morning after?', [['going', '🔁 Still going'], ['wrecked', '🫠 Completely wrecked'], ['train', '🚆 On the train home']]],
    ];
    const MAP = { 'front.nosleep': 'front-row', 'front.late': 'late-again', 'front.wing': 'squad-pass', 'dance.nosleep': 'sleep-cancelled', 'dance.late': 'bass-ridge',
      'dance.wing': 'never-ends', 'food.nosleep': 'nobody-slept', 'food.late': 'came-for-music', 'food.wing': 'squad-pass' };
    const LINE = { 'front-row': 'You queue before the gates open.', 'late-again': 'You miss the opener and still end up at the barricade.', 'squad-pass': 'You never arrive alone.',
      'sleep-cancelled': 'Your bed has filed a missing-person report.', 'bass-ridge': 'You hear the drop from the hostel and run.', 'never-ends': 'For you the night has an encore.',
      'nobody-slept': 'Fuelled by momos and bad decisions.', 'came-for-music': 'You came for the music. You stayed for the food.', 'last-train': 'One bag, one ticket, zero regrets.', 'post-fest-status': 'Currently unavailable until further notice.' };
    const stage = $('vibe-stage'), pick = []; let shown = null;
    const card = (d) => [...document.querySelectorAll('[data-fest]')].find((b) => b.dataset.fest.indexOf('campus-' + d + '--') > 0 && !b.hidden);
    function ask() {
      const i = pick.length, q = Q[i]; stage.replaceChildren();
      stage.append(el('p', 'v-step', 'Question ' + (i + 1) + ' of ' + Q.length), el('p', 'v-q', q[0]));
      const row = el('div', 'v-opts');
      q[1].forEach(([k, label]) => { const b = el('button', 'v-opt', label); b.type = 'button'; b.onclick = () => { pick.push(k); pick.length < Q.length ? ask() : result(); }; row.append(b); });
      stage.append(row); if (i) row.firstChild.focus();
    }
    function result() {
      let d = MAP[pick[0] + '.' + pick[1]];
      if (pick[2] === 'train' && pick[1] !== 'wing') d = 'last-train'; else if (pick[2] === 'wrecked' && pick[0] === 'food') d = 'post-fest-status';
      const c = card(d) || document.querySelector('[data-fest]:not([hidden])'); stage.replaceChildren();
      if (!c) { stage.append(el('p', 'v-q', 'The fest range is loading. Scroll down to see it.')); return; }
      const key = Object.keys(LINE).find((k) => c.dataset.fest.indexOf('campus-' + k + '--') > 0) || d, name = c.querySelector('b').textContent, src = c.querySelector('img');
      const out = el('div', 'v-res'), img = el('img'); img.src = src.getAttribute('src'); img.alt = src.alt; img.width = 600; img.height = 600;
      const txt = el('div'); txt.append(el('p', 'v-step', 'You are'), el('p', 'v-name', name), el('p', 'v-line', LINE[key] || ''));
      const btns = el('p', 'c-btns'), see = el('button', 'btn gold', 'See this tee'), wa = el('a', 'btn ghost', 'Send to your wing'), again = el('button', 'btn ghost', 'Try again');
      see.type = again.type = 'button'; see.dataset.fest = c.dataset.fest;            // the page's own click handler opens the product
      wa.target = '_blank'; wa.rel = 'noopener'; wa.href = 'https://wa.me/?text=' + encodeURIComponent('I got "' + name + '" on the fest quiz. ' + (LINE[key] || '') + ' What are you? https://roamwise.co.in/campus/#vibe');
      again.onclick = () => { pick.length = 0; ask(); };
      btns.append(see, wa, again); txt.append(btns); out.append(img, txt); stage.append(out); shown = out;
      if (!still) out.classList.add('pop');
      stage.setAttribute('tabindex', '-1'); stage.focus({ preventScroll: true });
    }
    ask(); void shown;
  })();

  /* ---------- group calculator: reads the price table under it ---------- */
  (function () {
    const box = $('calc'), table = document.querySelector('#group table'); if (!box || !table || !live) { if (box) box.hidden = true; return; }
    const num = (s) => Number(String(s).replace(/[^\d]/g, '')), MIN = [1, 5, 10, 25];
    const rows = [...table.tBodies[0].rows].map((r) => ({ name: r.cells[0].textContent, at: [1, 2, 3, 4].map((i) => num(r.cells[i].textContent)) })).filter((r) => r.at.every((n) => n > 0));
    if (!rows.length) { box.hidden = true; return; }
    const sel = $('calc-what'), n = $('calc-n'); rows.forEach((r, i) => sel.append(new Option(r.name, i)));
    function draw() {
      const r = rows[sel.value] || rows[0], q = Number(n.value), tier = MIN.filter((m) => q >= m).length - 1, each = r.at[tier], save = (r.at[0] - each) * q, next = MIN[tier + 1];
      $('calc-q').textContent = q + (q === 1 ? ' piece' : ' pieces');
      $('calc-each').textContent = rs(each) + ' each'; $('calc-total').textContent = rs(each * q) + ' in all';
      $('calc-save').textContent = save > 0 ? 'Your group saves ' + rs(save) + ' against buying one by one.' : 'Add friends to bring the price down.';
      $('calc-next').textContent = next ? (next - q) + ' more and every piece drops to ' + rs(r.at[tier + 1]) + '.' : 'This is the lowest price.';
      $('calc-coins').textContent = 'First campus order: ' + (q >= 10 ? '1,000' : '300') + ' free Coins for your next trip.';
      n.style.setProperty('--fill', ((q - 1) / (Number(n.max) - 1) * 100) + '%');
    }
    sel.onchange = n.oninput = draw; draw(); box.hidden = false;
  })();

  /* ---------- jump bar: show where you are ---------- */
  (function () {
    const links = [...document.querySelectorAll('.c-jump a[href^="#"]')]; if (!links.length || !('IntersectionObserver' in window)) return;
    const by = new Map(); links.forEach((a) => { const t = document.getElementById(a.getAttribute('href').slice(1)); const s = t && (t.closest('section') || t); if (s) by.set(s, a); });
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      if (!e.isIntersecting) return; links.forEach((a) => a.removeAttribute('aria-current')); const a = by.get(e.target); a.setAttribute('aria-current', 'true');
      const bar = a.parentNode; bar.scrollTo({ left: a.offsetLeft - bar.clientWidth / 2 + a.clientWidth / 2, behavior: still ? 'auto' : 'smooth' });
    }), { rootMargin: '-35% 0px -60% 0px' });
    by.forEach((_a, s) => io.observe(s));
  })();

  /* ---------- motion: sections rise in, the hero tee leans toward the pointer ---------- */
  const secs = document.querySelectorAll('main > section:not(.c-hero)');
  if ('IntersectionObserver' in window && !still) {
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -6% 0px' });
    secs.forEach((s) => { s.classList.add('rv'); io.observe(s); });
    const hero = document.querySelector('.c-hero'), tee = hero && hero.querySelector('img');
    if (tee && matchMedia('(hover: hover)').matches) {
      hero.addEventListener('pointermove', (e) => { const r = hero.getBoundingClientRect(); tee.style.transform = 'perspective(900px) rotateY(' + ((e.clientX - r.left) / r.width - 0.5) * 10 + 'deg) rotateX(' + (0.5 - (e.clientY - r.top) / r.height) * 8 + 'deg)'; });
      hero.addEventListener('pointerleave', () => { tee.style.transform = ''; });
    }
  }
})();
