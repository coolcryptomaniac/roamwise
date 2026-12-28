/* Creator Circle page: shows whether a city's seat is free and sends the application. Nothing is paid here. */
(function () {
  'use strict';
  const API = 'https://roamwise-api.founder-f53.workers.dev';
  const $ = (id) => document.getElementById(id);
  const key = (c) => String(c || '').toLowerCase().replace(/[^a-zऀ-ॿ]/g, '');
  let taken = [];
  fetch(API + '/shop/creators/cities').then((r) => r.json()).then((d) => { taken = (d.taken || []).map(key); check(); }).catch(() => {});
  function check() {
    const c = $('city').value.trim(), n = $('city-note');
    if (key(c).length < 2) { n.textContent = ''; return; }
    n.textContent = taken.includes(key(c)) ? c + ' already has its ambassador. Apply anyway and you will be first on the waiting list.' : '✓ The ' + c + ' seat is open.';
  }
  $('city').addEventListener('input', check);
  $('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData($('form')), out = $('out'), b = { agree: f.get('agree') === 'on' };
    for (const k of ['name', 'city', 'handle', 'followers', 'email', 'phone', 'about']) b[k] = String(f.get(k) || '').trim();
    out.className = '';
    if (!b.name || !b.city || !b.handle || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(b.email) || b.phone.replace(/\D/g, '').length < 10) { out.className = 'bad'; out.textContent = 'Please fill in your name, city, Instagram handle, email and WhatsApp number.'; return; }
    if (!b.agree) { out.className = 'bad'; out.textContent = 'Please tick the box to accept the deal.'; return; }
    $('send').disabled = true; out.textContent = 'Sending…';
    try {
      const r = await fetch(API + '/shop/creators/apply', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
      const d = await r.json().catch(() => ({}));
      out.className = r.ok ? 'ok' : 'bad'; out.textContent = d.message || (r.ok ? 'Thank you! We will write to you soon.' : 'That did not go through. Please try again.');
      if (r.ok) $('form').reset(); else $('send').disabled = false;
    } catch (_) { out.className = 'bad'; out.textContent = 'No connection. Please try again.'; $('send').disabled = false; }
  });
  $('space-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = String(new FormData($('space-form')).get('email') || '').trim(), out = $('space-out');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { out.className = 'bad'; out.textContent = 'Please enter the email you applied with.'; return; }
    $('space-send').disabled = true; out.className = ''; out.textContent = 'Sending…';
    try {
      const r = await fetch(API + '/shop/creators/space-link', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email }) });
      const d = await r.json().catch(() => ({}));
      out.className = r.ok ? 'ok' : 'bad'; out.textContent = d.message || (r.ok ? 'Check your email.' : 'That did not go through. Please try again.');
    } catch (_) { out.className = 'bad'; out.textContent = 'No connection. Please try again.'; }
    $('space-send').disabled = false;
  });
})();
