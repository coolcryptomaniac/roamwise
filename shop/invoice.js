/* roamwise.co.in/shop/invoice.html?o=&k=&t= : shows the buyer's GST invoice / credit note on our own domain (the signed
 * link from the order email and My orders), with Download and Print / Save as PDF. Fetched from the shop API. */
(function () {
  'use strict';
  const q = new URLSearchParams(location.search), o = q.get('o') || '', k = q.get('k') === 'credit' ? 'credit' : 'invoice', t = q.get('t') || '';
  const msg = document.getElementById('msg'), fr = document.getElementById('doc');
  if (!/^RWS-[A-HJKMNP-Z2-9]{10}$/.test(o) || !t) { msg.textContent = 'This invoice link is not complete. Open 📦 My orders at roamwise.co.in/shop for a fresh one.'; return; }
  fetch('https://roamwise-api.founder-f53.workers.dev/shop/invoice?o=' + encodeURIComponent(o) + '&k=' + k + '&t=' + encodeURIComponent(t))
    .then((r) => r.text().then((h) => ({ ok: r.ok, h })))
    .then(({ ok, h }) => {
      if (!ok) { const d = new DOMParser().parseFromString(h, 'text/html'); msg.textContent = (d.querySelector('p') || {}).textContent || 'This invoice is not available right now.'; return; }
      msg.hidden = true; fr.hidden = false; fr.srcdoc = h;
      const name = (k === 'credit' ? 'RoamWise-credit-note-' : 'RoamWise-invoice-') + o + '.html';
      const dl = document.getElementById('dl'), pr = document.getElementById('pr');
      dl.hidden = pr.hidden = false;
      dl.addEventListener('click', () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([h], { type: 'text/html' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); });
      pr.addEventListener('click', () => { try { fr.contentWindow.print(); } catch (_) { window.print(); } });
    })
    .catch(() => { msg.textContent = 'Could not load the invoice. Check your connection and try again.'; });
})();
