/* Shop invoices and credit notes (founder decision, 5 Dec 2026): every paid shop order gets an invoice, every refund
 * a credit note, numbered gap-free per financial year and kept as permanent records:
 *   - R2 RECORDS  invoices/shop/<FY>/<number>.html   (the copy of record, kept 6+ years for GST)
 *   - the founder's Google Drive vault (drive-vault.js, when VAULT_DRIVE_FOLDER_ID is set), a second readable copy
 *   - the order itself: invoiceNo / creditNoteNo, so the buyer's "My orders" can show the invoice.
 * Numbers are claimed with create-if-absent docs shopInvoiceNumbers/<series>_<FY>_<seq>, so two runs can never issue
 * the same number. Seller details come from Firestore invoiceConfig/seller (legalName, gstin, gstRegistered, address,
 * state, email). GST is shown only when the seller is GST registered; otherwise the document is a Bill of Supply.
 * Prices on the shop include GST; the tax is worked back out of each line at its product's rate (5% apparel, 18% others). */

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inr = (paise) => '₹' + (Math.round(paise) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/* Indian financial year of an ISO date (IST): 2026-12-05 -> "2026-27" */
export function fyOf(iso) {
  const d = new Date(Date.parse(iso || 0) + 5.5 * 3600 * 1000);
  const y = d.getUTCFullYear(), start = d.getUTCMonth() >= 3 ? y : y - 1;
  return start + '-' + String((start + 1) % 100).padStart(2, '0');
}

export function docNumber(series, fy, seq) {
  return (series === 'credit' ? 'RWS-CN-' : 'RWS-INV-') + fy.replace('-', '') + '-' + String(seq).padStart(5, '0');
}

/* Per line: taxable value and GST worked out of a GST-inclusive price, after its share of the discount. */
export function taxLines(order, registered) {
  const lines = (order.lines || []).map((l) => {
    const gross = (Number(l.linePaise) || (Number(l.unitPaise) || 0) * (Number(l.qty) || 0)) - (Number(l.discountPaise) || 0);
    const rate = registered ? (Number(l.gstRate) >= 0 && Number(l.gstRate) <= 0.28 ? Number(l.gstRate) : 0.05) : 0;
    const taxable = Math.round(gross / (1 + rate));
    return { name: l.name, variant: l.variantLabel, qty: l.qty, ratePct: Math.round(rate * 100), grossPaise: gross, taxablePaise: taxable, taxPaise: gross - taxable };
  });
  const ship = Number(order.shippingPaise) || 0;
  if (ship > 0) {
    const rate = registered ? 0.18 : 0, taxable = Math.round(ship / (1 + rate));
    lines.push({ name: 'Delivery', variant: '', qty: 1, ratePct: Math.round(rate * 100), grossPaise: ship, taxablePaise: taxable, taxPaise: ship - taxable });
  }
  const coins = Number(order.coinsPaise) || 0;
  return { lines, coinsPaise: coins, totalPaise: Number(order.totalPaise) || 0 };
}

const STATE_CODE = { '05': 'Uttarakhand' };
export function sellerOf(raw) {
  const s = raw || {};
  const gstin = /^[0-9]{2}[A-Z0-9]{13}$/.test(String(s.gstin || '').toUpperCase()) ? String(s.gstin).toUpperCase() : '';
  return {
    legalName: String(s.legalName || 'RoamWise').slice(0, 120), tradeName: String(s.tradeName || 'RoamWise').slice(0, 80),
    gstin: s.gstRegistered === true ? gstin : '', registered: s.gstRegistered === true && !!gstin,
    address: String(s.address || 'Almora, Uttarakhand, India').slice(0, 240), state: String(s.state || (gstin && STATE_CODE[gstin.slice(0, 2)]) || 'Uttarakhand').slice(0, 40),
    email: String(s.email || 'support@roamwise.co.in').slice(0, 120),
  };
}

/* The document itself: one self-contained HTML page (prints to A4). No phone number or full address of the buyer
 * beyond what an invoice needs (name, city, state, PIN). */
export function invoiceHtml(order, sellerRaw, { kind = 'invoice', number, issuedAt, against } = {}) {
  const seller = sellerOf(sellerRaw);
  const t = taxLines(order, seller.registered);
  const c = order.customer || {}, ship = order.ship || {};
  const credit = kind === 'credit';
  const title = credit ? 'Credit Note' : seller.registered ? 'Tax Invoice' : 'Bill of Supply';
  const intra = seller.registered && String(ship.state || '').toLowerCase() === seller.state.toLowerCase();
  const rows = t.lines.map((l) => '<tr><td>' + esc(l.name) + (l.variant ? '<br><small>' + esc(l.variant) + '</small>' : '') + '</td><td class="n">' + esc(l.qty)
    + '</td><td class="n">' + inr(l.taxablePaise) + '</td>' + (seller.registered ? '<td class="n">' + l.ratePct + '%<br><small>' + inr(l.taxPaise) + '</small></td>' : '')
    + '<td class="n">' + inr(l.grossPaise) + '</td></tr>').join('');
  const tax = t.lines.reduce((s, l) => s + l.taxPaise, 0);
  const taxRow = seller.registered ? (intra ? '<tr><td>CGST</td><td class="n">' + inr(Math.floor(tax / 2)) + '</td></tr><tr><td>SGST</td><td class="n">' + inr(tax - Math.floor(tax / 2)) + '</td></tr>'
    : '<tr><td>IGST</td><td class="n">' + inr(tax) + '</td></tr>') : '';
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(title + ' ' + number) + '</title>'
    + '<style>body{font:14px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#1c1a24;background:#f6f4f0;margin:0;padding:24px}main{max-width:760px;margin:auto;background:#fff;border-radius:14px;padding:32px;box-shadow:0 4px 24px rgba(0,0,0,.06)}'
    + 'h1{font-size:22px;margin:0}header{display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap;border-bottom:2px solid #e3a84a;padding-bottom:16px;margin-bottom:16px}.muted{color:#6b6676}'
    + 'table{width:100%;border-collapse:collapse;margin:16px 0}th,td{padding:8px 6px;border-bottom:1px solid #eee;text-align:left;vertical-align:top}th{font-size:12px;text-transform:uppercase;color:#6b6676}.n{text-align:right;white-space:nowrap}'
    + '.tot{max-width:320px;margin-left:auto}.tot td{border:0;padding:4px 6px}.grand td{font-weight:700;font-size:16px;border-top:2px solid #1c1a24}small{color:#6b6676}@media print{body{background:#fff;padding:0}main{box-shadow:none}}</style></head><body><main>'
    + '<header><div><h1>' + esc(title) + '</h1><div class="muted">' + esc(number) + ' · ' + esc(String(issuedAt || '').slice(0, 10)) + '</div>'
    + (against ? '<div class="muted">Against invoice ' + esc(against) + '</div>' : '') + '<div class="muted">Order ' + esc(order.orderId || '') + '</div></div>'
    + '<div style="text-align:right"><b>' + esc(seller.legalName) + '</b>' + (seller.tradeName !== seller.legalName ? '<br>' + esc(seller.tradeName) : '') + '<br><small>' + esc(seller.address) + '</small>'
    + (seller.gstin ? '<br><small>GSTIN ' + esc(seller.gstin) + '</small>' : '') + '<br><small>' + esc(seller.email) + '</small></div></header>'
    + '<div><b>Billed to</b><br>' + esc(c.name || '') + '<br><small>' + esc([ship.city, ship.state, ship.pin].filter(Boolean).join(', ')) + '</small>'
    + (seller.registered ? '<br><small>Place of supply: ' + esc(ship.state || seller.state) + '</small>' : '') + '</div>'
    + '<table><thead><tr><th>Item</th><th class="n">Qty</th><th class="n">' + (seller.registered ? 'Taxable value' : 'Value') + '</th>' + (seller.registered ? '<th class="n">GST</th>' : '') + '<th class="n">Amount</th></tr></thead><tbody>' + rows + '</tbody></table>'
    + '<table class="tot"><tbody>' + taxRow + (t.coinsPaise ? '<tr><td>RoamWise Coins used</td><td class="n">−' + inr(t.coinsPaise) + '</td></tr>' : '')
    + '<tr class="grand"><td>' + (credit ? 'Refunded' : 'Total paid') + '</td><td class="n">' + inr(t.totalPaise) + '</td></tr></tbody></table>'
    + '<p class="muted">' + (seller.registered ? 'Prices include GST.' : 'Supplier not registered under GST: no GST charged (Bill of Supply).')
    + (credit ? ' This credit note cancels the amount above; the refund goes back to the original payment method.' : ' Paid online via ' + esc(order.method === 'wallet' ? 'RoamWise wallet' : 'Cashfree') + '.') + '</p>'
    + '<p class="muted">Thank you for supporting a small brand from Almora. — RoamWise</p></main></body></html>';
}

/* Issue (once) the invoice or credit note for an order. deps: { createDocIfAbsent, updateDoc, getDoc, archive, vault, now }.
 * Returns { number } or null. Never throws. */
export async function issueShopDoc(env, ctx, id, order, kind, deps) {
  try {
    const field = kind === 'credit' ? 'creditNoteNo' : 'invoiceNo';
    if (order[field]) return { number: order[field] };
    if (kind !== 'credit' && order.status !== 'paid') return null;
    const issuedAt = deps.now().toISOString(), fy = fyOf(issuedAt);
    const seller = await deps.getDoc(env, ctx.accessToken, ctx.projectId, 'invoiceConfig/seller').catch(() => null);
    /* the order's own claim doc makes this idempotent: a second run finds it and reuses the number */
    const mine = await deps.getDoc(env, ctx.accessToken, ctx.projectId, 'shopInvoiceByOrder/' + kind + '_' + id).catch(() => null);
    let number = mine && mine.number;
    if (!number) {
      const last = await deps.getDoc(env, ctx.accessToken, ctx.projectId, 'shopInvoiceSeq/' + kind + '_' + fy).catch(() => null);
      let seq = (last && Number(last.seq)) || 0;
      for (let tries = 0; tries < 50 && !number; tries++) {
        seq += 1;
        if (await deps.createDocIfAbsent(env, ctx.accessToken, ctx.projectId, 'shopInvoiceNumbers', kind + '_' + fy + '_' + seq, { orderId: id, kind, fy, seq, claimedAt: issuedAt })) number = docNumber(kind, fy, seq);
      }
      if (!number) return null;
      await deps.updateDoc(env, ctx.accessToken, ctx.projectId, 'shopInvoiceSeq/' + kind + '_' + fy, { seq, at: issuedAt }).catch(() => {});
      await deps.createDocIfAbsent(env, ctx.accessToken, ctx.projectId, 'shopInvoiceByOrder', kind + '_' + id, { number, issuedAt }).catch(() => {});
    }
    const html = invoiceHtml({ ...order, orderId: order.orderId || id }, seller, { kind, number, issuedAt, against: kind === 'credit' ? order.invoiceNo : '' });
    const key = 'invoices/shop/' + fy + '/' + number + '.html';
    const stored = await deps.archive(env, key, html, 'text/html; charset=utf-8', kind === 'credit' ? 'shop-credit-note' : 'shop-invoice').catch(() => false);
    let vaultId = '';
    try { const v = await deps.vault(env, { name: number + '_' + id + '.html', description: (kind === 'credit' ? 'Shop credit note ' : 'Shop invoice ') + number + ' for order ' + id + '.' }, html); vaultId = (v && v.id) || ''; } catch (_) { /* R2 is the record */ }
    await deps.updateDoc(env, ctx.accessToken, ctx.projectId, 'shopOrders/' + id, {
      [field]: number, [kind === 'credit' ? 'creditNoteKey' : 'invoiceKey']: key, [kind === 'credit' ? 'creditNoteAt' : 'invoiceAt']: issuedAt,
      ...(stored ? {} : { [kind + 'ArchiveFailed']: true }), ...(vaultId ? { [kind + 'VaultId']: vaultId } : {}), updatedAt: issuedAt,
    });
    return { number, key };
  } catch (_) { return null; }
}
