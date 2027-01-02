/* Support desk on /admin/cinema/ : tickets for people who paid directly, group codes, and help for one buyer. Server: worker/handlers/cinema-desk.js */
const API = 'https://roamwise-api.founder-f53.workers.dev/cinema/admin/', PAGE = 'https://roamwise.co.in/lauhmukut/';
const $ = (id) => document.getElementById(id), el = (t, c, x) => { const n = document.createElement(t); if (c) n.className = c; if (x != null) n.textContent = x; return n; };
const rs = (p) => '₹' + (p / 100).toLocaleString('en-IN'), day = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
const time = (iso) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
const PACK = { film: 'the film', learn: 'the film and the tutorial', creator: 'the film, the tutorial and the prompts' }, HOW = { upi: 'UPI', cash: 'Cash', bank: 'Bank', paypal: 'PayPal', free: 'Free' };
/* The message the viewer gets. Plain words, one link, the code for anyone who cannot open the link. */
export function message({ name, code, pack, expiresAt, opensAt, group }, now = Date.now()) {
  const early = Date.parse(opensAt) > now;
  return ['Namaste' + (name ? ' ' + name : '') + ', here is your Lauh-Mukut ticket: ' + PACK[pack] + '.', '',
    '1. Open this link: ' + PAGE + '#code=' + code, '2. Sign in with Google or your email, and press "Add to my account".',
    early ? '3. The film opens on ' + time(opensAt) + '. Press Play then, or on any day in the 30 days after.' : '3. Press Play on any day within 30 days.', '',
    'Your 48 hours start when you first press Play, not before.', 'Code: ' + code + (group ? '. One ticket per person.' : '. It works once, for one person.') + ' Add it by ' + day(expiresAt) + '.', '', 'Any trouble, just reply here. Mohit'].join('\n');
}
export function desk(call, say) {
  const send = (box, text, phone) => {
    const b = el('div', 'ob-btns'), ta = el('textarea'); ta.value = text; ta.rows = 9; ta.style.width = '100%'; ta.setAttribute('aria-label', 'Message to send');
    const wa = el('button', 'ob-btn', phone ? 'Open in WhatsApp' : 'Choose a WhatsApp chat'), cp = el('button', 'ob-btn alt', 'Copy'); wa.type = cp.type = 'button';
    const to = phone ? (phone[0] === '+' ? phone.slice(1) : '91' + phone) : '';
    wa.onclick = () => window.open('https://wa.me/' + to + '?text=' + encodeURIComponent(ta.value), '_blank', 'noopener'); cp.onclick = () => navigator.clipboard.writeText(ta.value).then(() => { cp.textContent = 'Copied'; });
    b.append(wa, cp); box.append(ta, b);
  };
  const paid = () => { const m = $('dHow').value, ref = ['upi', 'bank', 'paypal'].includes(m); $('dRsBox').hidden = m === 'free'; $('dRefBox').hidden = !ref; $('dCheck').hidden = m === 'free'; };
  $('dHow').onchange = paid; paid();
  $('dForm').onsubmit = async (e) => {
    e.preventDefault(); const box = $('dOut'), go = e.submitter; box.replaceChildren(); if (go) go.disabled = true;
    try {
      const m = $('dHow').value, name = $('dName').value.trim(), j = await call({ pack: $('dPack').value, count: +$('dN').value, days: 30, label: name + ', ' + HOW[m], method: m, rupees: +$('dRs').value || 0, ref: $('dRef').value, phone: $('dPhone').value }, API + 'pass');
      if (j.warning) box.append(el('p', 'ob-msg bad', j.warning));
      j.codes.forEach((code, i) => { if (j.codes.length > 1) box.append(el('h3', '', 'Ticket ' + (i + 1) + ': ' + code)); send(box, message({ name: j.codes.length > 1 ? '' : name.split(' ')[0], code, pack: $('dPack').value, expiresAt: j.expiresAt, opensAt: j.opensAt }), j.codes.length > 1 ? '' : $('dPhone').value.trim() && phoneOf($('dPhone').value)); });
      say('Made. The ticket works once the cinema is switched on.'); $('dRef').value = ''; list();
    } catch (x) { box.append(el('p', 'ob-msg bad', x.message)); }
    if (go) go.disabled = false;
  };
  const phoneOf = (v) => { const d = v.replace(/[^\d+]/g, ''); return d[0] === '+' ? d : d.replace(/^0+/, '').slice(-10); };
  $('gForm').onsubmit = async (e) => {
    e.preventDefault(); const box = $('gOut'); box.replaceChildren();
    try { const j = await call({ group: true, pack: 'film', max: +$('gMax').value, days: +$('gDays').value, label: $('gName').value, code: $('gCode').value, method: +$('gRs').value ? 'bank' : 'free', rupees: +$('gRs').value || 0, ref: $('gRef').value }, API + 'pass'); send(box, message({ code: j.codes[0], pack: 'film', expiresAt: j.expiresAt, opensAt: j.opensAt, group: true }), ''); list(); } catch (x) { box.append(el('p', 'ob-msg bad', x.message)); }
  };
  async function list() {
    const { codes } = await call(null, API + 'pass'), box = $('cRows'); box.replaceChildren(); const got = codes.reduce((n, c) => n + c.paise, 0);
    $('cSum').textContent = codes.length ? codes.length + ' latest codes. Money received outside the site: ' + rs(got) + '. Give this figure to your CA together with the Cashfree report.' : 'No codes yet.';
    codes.slice(0, 40).forEach((c) => box.append(pass(c, list)));
  }
  function pass(c, done) {
    const row = el('div', 'rv-row'), b = el('div', 'ob-btns'), code = el('code', '', c.code); code.style.userSelect = 'all';
    row.append(el('strong', '', c.label + ' · ' + (c.max > 1 ? c.used + ' of ' + c.max + ' used' : c.used ? 'used by ' + c.usedBy : c.active ? 'not used yet' : 'stopped or expired')), el('p', '', [c.pack, HOW[c.method] && c.method !== 'free' ? HOW[c.method] + ' ' + rs(c.paise) : '', c.ref, c.phone, 'add by ' + day(c.expiresAt)].filter(Boolean).join(' · ')), code);
    if (c.active && (c.max > 1 || !c.used)) { const k = el('button', 'ob-btn small alt', 'Stop this code'); k.type = 'button'; k.onclick = async () => { if (!confirm('Stop ' + c.code + '? People who already added it keep their ticket.')) return; try { await call({ act: 'stop', code: c.code }, API + 'pass'); done(); } catch (x) { say(x.message, true); } }; b.append(k); }
    row.append(b); return row;
  }
  const STATE = { paid: 'Open ticket', awaiting_payment: 'Payment not finished', expired: 'Never paid', payment_setup_failed: 'Payment did not start', refunded: 'Refunded', cancelled: 'Cancelled', moved: 'Moved to another account' };
  function order(o, opensAt) {
    const row = el('div', 'rv-row'), b = el('div', 'ob-btns'), note = el('div');
    if (o.attention) row.append(el('p', 'ob-msg bad', o.attention === 'paid_twice' ? 'Paid twice for the same ticket. Refund this one.' : 'The amount does not match. Check this order in Cashfree before doing anything.'));
    row.append(el('strong', '', (o.name || 'No name') + ' · ' + (STATE[o.status] || o.status) + (o.gift ? ' (gift)' : '')), el('p', '', [o.email, o.phone, rs(o.paise), time(o.at), o.id].filter(Boolean).join(' · ')),
      el('p', '', o.status !== 'paid' ? '' : o.gift ? 'Gift code ' + o.giftCode : o.startedAt ? 'Pressed Play ' + time(o.startedAt) + '. Time ends ' + time(o.until) + '.' : 'Not started. Can start until ' + time(o.until) + '.'));
    const act = (act, label, ask) => { const k = el('button', 'ob-btn small alt', label); k.type = 'button'; k.onclick = async () => { if (ask && !confirm(ask)) return; k.disabled = true; try { const j = await call({ id: o.id, act }, API + 'order'); note.replaceChildren(el('p', 'ob-msg', j.message)); if (j.code) send(note, message({ name: (o.name || '').split(' ')[0], code: j.code, pack: o.pack, expiresAt: new Date(Date.now() + 60 * 86400000).toISOString(), opensAt }), o.phone); } catch (x) { note.replaceChildren(el('p', 'ob-msg bad', x.message)); k.disabled = false; } }; b.append(k); };
    if (o.status === 'paid') { act('resend', 'Send the email again'); if (!o.gift) { act('again', 'Give a fresh 48 hours', 'Give ' + o.name + ' a fresh 48 hours?'); act('switch', 'Move to another account', 'Take the ticket off ' + o.email + ' and make a code for another account?'); } }
    if (['paid', 'moved'].includes(o.status) && o.paise > 0) act('refund', 'Refund ' + rs(o.paise), 'Send ' + rs(o.paise) + ' back to ' + o.name + ' (' + o.email + ')? This cannot be undone.' + (o.startedAt ? ' They already pressed Play.' : ''));
    if (o.status === 'paid' && !o.paise) act('cancel', 'Cancel ticket', 'Cancel this ticket? If they paid you directly, send that money back yourself.');
    if (o.attention) act('ok', 'Mark as done');
    row.append(b, note); return row;
  }
  async function find(q) { const box = $('fRows'); box.replaceChildren(el('p', '', 'Looking…')); try { const r = await call(null, API + 'find?q=' + encodeURIComponent(q)); box.replaceChildren(...r.orders.map((o) => order(o, r.opensAt)), ...r.codes.map((c) => pass(c, () => find(q)))); if (!r.orders.length && !r.codes.length) box.append(el('p', '', q === 'attention' ? 'Nothing needs you.' : 'Nothing found. Ask which email they signed in with, or for the order number.')); } catch (x) { box.replaceChildren(el('p', 'ob-msg bad', x.message)); } }
  $('fForm').onsubmit = (e) => { e.preventDefault(); find($('fQ').value.trim()); }; $('fAtt').onclick = () => find('attention');
  return { start: () => Promise.all([list(), find('attention')]) };
}
