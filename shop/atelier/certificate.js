/* Certificate page: shows a certificate only when the Worker's ledger and signature confirm it. */
(function () {
  'use strict';
  const el = (t, c, txt) => { const e = document.createElement(t); if (c) e.className = c; if (txt != null) e.textContent = txt; return e; };
  const box = document.getElementById('cert'), c = new URLSearchParams(location.search).get('c') || '';
  document.getElementById('print').addEventListener('click', (e) => { e.preventDefault(); print(); });
  const bad = (t) => box.replaceChildren(el('p', 'eyebrow', 'Certificate of authenticity'), el('p', 'bad', t));
  if (!c) { bad('No certificate number was given.'); return; }
  fetch('https://roamwise-api.founder-f53.workers.dev/shop/atelier/verify?c=' + encodeURIComponent(c)).then((r) => r.json()).then((d) => {
    if (!d.genuine) { bad('This number is not in our record. It is not a RoamWise Atelier certificate.'); return; }
    const date = new Date(d.issued + 'T00:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
    box.replaceChildren(el('p', 'eyebrow', 'Certificate of authenticity'), el('h1', '', d.piece), el('p', 'sub', d.sub),
      el('p', 'num', d.number + ' / ' + d.edition), el('p', 'who', d.owner), el('p', '', (d.city ? d.city + ' · ' : '') + date),
      el('p', '', 'This piece is one of ' + d.edition + ' that will ever be made. No further pieces of this artwork will be issued by RoamWise.'),
      el('p', 'code', d.certificate), el('p', 'sig', 'MOHIT PANDEY · FOUNDER, ROAMWISE · ALMORA'));
  }).catch(() => bad('Could not check this certificate just now. Please try again.'));
})();
