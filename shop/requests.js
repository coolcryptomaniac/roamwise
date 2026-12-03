/* Custom-design and bulk-order requests (3 Dec 2026). The art is previewed on a tee in the browser only;
 * the request (and art) goes to the Worker (POST /shop/request), which stores it privately and emails the
 * founder. Nothing is charged here. */
(function () {
  'use strict';
  const API = String(window.RW_SHOP_API || 'https://roamwise-api.founder-f53.workers.dev').replace(/\/$/, '');
  const $ = (id) => document.getElementById(id);
  const sheet = $('req'), form = $('req-form');
  if (!sheet || !form) return;
  const COPY = {
    custom: ['Your design, our print', 'Send your art and what you need. We reply with a price and a mockup, usually within a day. Nothing is charged until you approve.', 1],
    bulk: ['Bulk order · 10+ items', 'Teams, colleges, events and gifting. Add 10+ items to your bag for 10% to 20% off automatically, or tell us what you need here for a quote.', 10],
  };
  let prevUrl = '';
  function open(kind) {
    const [title, intro, min] = COPY[kind];
    $('req-kind').value = kind; $('req-title').textContent = title; $('req-intro').textContent = intro;
    $('req-art-box').hidden = kind !== 'custom'; $('req-rights-l').hidden = kind !== 'custom'; $('req-org-l').hidden = kind !== 'bulk';
    $('req-qty').min = String(min); if (Number($('req-qty').value) < min) $('req-qty').value = String(min);
    $('req-status').textContent = '';
    if (window.RWShop && window.RWShop.openSheet) window.RWShop.openSheet(sheet); else { sheet.hidden = false; }
  }
  document.querySelectorAll('[data-req]').forEach((b) => b.addEventListener('click', () => open(b.dataset.req)));
  if (/^#(custom|bulk)$/.test(location.hash)) setTimeout(() => open(location.hash.slice(1)), 300);
  $('req-file').addEventListener('change', () => {
    const f = $('req-file').files[0];
    if (prevUrl) URL.revokeObjectURL(prevUrl);
    if (!f) { $('req-prev').hidden = true; return; }
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) { $('req-status').textContent = 'Please choose a PNG, JPG or WEBP image.'; $('req-file').value = ''; return; }
    if (f.size > 15 * 1024 * 1024) { $('req-status').textContent = 'That file is over 15 MB. Please choose a smaller one.'; $('req-file').value = ''; return; }
    prevUrl = URL.createObjectURL(f); $('req-prev').src = prevUrl; $('req-prev').hidden = false; $('req-status').textContent = 'Preview on a black oversized tee (back print, 12 × 14 in).';
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('req-send'); btn.disabled = true; $('req-status').textContent = 'Sending…';
    const fd = new FormData(form);
    if ($('req-kind').value !== 'custom') fd.delete('art');
    let r = null;
    try { const res = await fetch(API + '/shop/request', { method: 'POST', body: fd }); r = { ok: res.ok, data: await res.json().catch(() => ({})) }; } catch (_) { r = null; }
    btn.disabled = false;
    if (!r) { $('req-status').textContent = 'Could not send. Check your connection, or message us on WhatsApp.'; return; }
    $('req-status').textContent = r.data.message || (r.ok ? 'Sent!' : 'Could not send your request.');
    if (r.ok) { form.reset(); $('req-prev').hidden = true; btn.textContent = '✓ Sent'; setTimeout(() => { btn.textContent = 'Send request'; }, 4000); }
  });
})();
