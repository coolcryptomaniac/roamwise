/* What happens to a paid stay, with nobody watching (founder decision, 8 Nov 2026):
 *   paid      -> the host (Amor's desk, or the founder for RoamWise stays) gets Confirm / Can't host / Need more time
 *                links, the founder gets Confirm / Refund links, and the guest is told what happens next.
 *   confirm   -> guest is told the stay is confirmed.
 *   can't host, founder refund, or no answer by the deadline (24 h, or 72 h after one "need more time")
 *             -> the full amount goes to the guest's RoamWise wallet at once; from there it goes back to the bank
 *                by itself (worker/handlers/wallet.js) unless the guest keeps it or books another stay.
 * Links are HMAC-signed with WALLET_LINK_SECRET and expire after 7 days. Orders live in RW_KV (stayorder:<id>);
 * open decisions are indexed as staydue:<id> so the hourly job only reads what it must.
 * Stays with connected calendars (stay-availability.js, 29 Nov 2026): confirmed instantly when every calendar shows
 * a room free and the owner chose "Instant"; otherwise the host has 20 minutes (no extension) before the automatic
 * refund. The guest's status page settles an overdue 20-minute decision the moment it is opened (settleIfOverdue),
 * and the hourly job catches the rest. */
import { sendMail } from '../lib/mailer.js';
import { inviteLineFor } from './referrals.js';
import { signLink, verifyLink, spendCoins } from '../lib/wallet-core.js';
import { creditWallet, walletLinkFor, loadWallet, saveWallet } from './wallet.js';
import { recordStayInvoice, queuePayout, onStayRefunded } from './stay-finance.js';
import { decideOnPayment, releaseHold, setHold, CONFIRM_MINUTES } from './stay-availability.js';
import { scheduleEscalation, offerRescue } from './stay-rescue.js';
import { sendWhatsAppTemplate } from '../lib/whatsapp.js';
import { pushToUid } from '../lib/push-notify.js';

export const DECIDE_FIRST_MS = 24 * 3600 * 1000;
export const DECIDE_MAX_MS = 72 * 3600 * 1000;
const API = 'https://roamwise-api.founder-f53.workers.dev';
const SITE = 'https://roamwise.co.in';
const TTL = { expirationTtl: 60 * 60 * 24 * 180 };
const ACTIONS = { confirm: 'host', decline: 'host', extend: 'host', fconfirm: 'founder', refund: 'founder' };
const ARRIVED = 'arrived';
const ORDER_RE = /^rwstay_[a-f0-9]{32}$/;
const FOUNDER = 'founder@roamwise.co.in';

const getOrder = (env, id) => env.RW_KV.get('stayorder:' + id, 'json');
const putOrder = (env, r) => env.RW_KV.put('stayorder:' + r.id, JSON.stringify(r), TTL);
const rs = (n) => 'Rs ' + Number(n || 0).toLocaleString('en-IN');

async function link(env, id, action, nowMs) {
  const t = await signLink(env.WALLET_LINK_SECRET, 'decide', id + ':' + action, nowMs + 7 * 24 * 3600 * 1000);
  return API + '/stays/decide?o=' + id + '&a=' + action + '&t=' + t;
}

/* Called once when a stay order is verified PAID (webhook or status poll). Idempotent. */
export async function onStayPaid(env, record, nowMs = Date.now(), deps = {}) {
  if (record.decisionDue) return record;
  const send = deps.sendMail || sendMail;
  /* Coins discount (stay-cashfree.js): spend them now that the card/UPI part is paid. If the guest spent some coins
     elsewhere in the meantime, RoamWise absorbs the difference; coins are promotional, never the guest's money. */
  if (record.coinsApplied > 0 && !record.coinsSettled && record.coinKey) {
    const w = await loadWallet(env, record.coinKey);
    const r = w ? spendCoins(w, record.coinsApplied, record.id, nowMs) : { total: 0, used: [] };
    if (r.total) await saveWallet(env, record.coinKey, r.wallet);
    record.coinsSettled = true; record.coinsUsed = r.total;
    record.paidFromLots = [...(record.paidFromLots || []), ...r.used];
  }
  const d = await (deps.decide || decideOnPayment)(env, record, deps).catch(() => ({ path: 'legacy' }));
  record.status = 'paid_pending_confirmation';
  record.paidAt = record.paidAt || new Date(nowMs).toISOString();
  if (d.path !== 'legacy') { record.calendarSaid = d.avail ? d.avail.state : 'unknown'; record.checkinCode = record.checkinCode || String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000)); }
  if (d.path === 'instant') {
    record.decisionDue = record.paidAt;
    await putOrder(env, record);
    try { await recordStayInvoice(env, record, 'first', record.amount, nowMs, deps); } catch (_) { /* queued for retry inside */ }
    await confirmStay(env, record, 'calendar', nowMs, deps);
    await hostNotice(env, d.cal, record, null, deps);
    await send(env, { to: FOUNDER, subject: 'Instant booking ' + record.id.slice(-6) + ': ' + record.property, text: record.property + ' · ' + record.checkin + ' to ' + record.checkout + ' · ' + rs(record.amount) + '. Confirmed automatically from the property calendars.' });
    return record;
  }
  record.fastConfirm = d.path === 'fast';
  record.decisionDue = new Date(nowMs + (record.fastConfirm ? CONFIRM_MINUTES * 60000 : DECIDE_FIRST_MS)).toISOString();
  await putOrder(env, record);
  await env.RW_KV.put('staydue:' + record.id, record.decisionDue, TTL);
  /* RoamWise's GST invoice for this payment (issued by the daily invoice sweep). */
  try { await recordStayInvoice(env, record, 'first', record.amount, nowMs, deps); } catch (_) { /* queued for retry inside */ }
  if (env.WALLET_LINK_SECRET) {
    const L = {};
    for (const a of Object.keys(ACTIONS)) L[a] = await link(env, record.id, a, nowMs);
    record.hostLinks = { confirm: L.confirm, decline: L.decline, extend: L.extend };
    record.founderLinks = { fconfirm: L.fconfirm, refund: L.refund };
    if (record.fastConfirm) {
      await hostNotice(env, d.cal, record, L, deps);
      if (d.cal && d.cal.hostPhone) await (deps.whatsapp || sendWhatsAppTemplate)(env, d.cal.hostPhone, 'host_confirm_request', [record.property, record.checkin + ' to ' + record.checkout, String(CONFIRM_MINUTES)], L.confirm);
      await putOrder(env, record);
      await scheduleEscalation(env, record, nowMs);
    }
    await send(env, { to: FOUNDER, subject: 'Paid stay ' + record.id.slice(-6) + ': confirm or refund', text: [
      record.property + ' · ' + record.checkin + ' to ' + record.checkout + ' · ' + record.nights + ' night(s)',
      'Paid: ' + rs(record.amount) + (record.kind === 'advance' ? ' (booking advance)' : ''),
      'Guest: ' + record.email + ' · ' + record.phone,
      '', 'Confirm (room is booked): ' + L.fconfirm, 'Refund to guest wallet now: ' + L.refund,
      '', 'Links for the host (forward on WhatsApp if needed):', 'Confirm: ' + L.confirm, "Can't host: " + L.decline, 'Need more time (once, up to 72 h): ' + L.extend,
      '', 'If nobody answers by ' + record.decisionDue + ' the money goes to the guest wallet automatically.',
    ].join('\n') });
  }
  await send(env, { to: record.email, subject: 'Payment received: ' + record.property, text: [
    'Namaste! We have received ' + rs(record.amount) + ' for ' + record.property + ', ' + record.checkin + ' to ' + record.checkout + '.',
    'Your reference: ' + record.id, '',
    record.fastConfirm ? 'The property confirms within ' + CONFIRM_MINUTES + ' minutes. If it does not, we offer you nearby stays that are free on your dates, or your money back in full.' : 'We are confirming the room with the property now and will write to you within 24 hours.',
    ...(record.balance > 0 ? ['This was your advance. The balance of ' + rs(record.balance) + ' is due by ' + record.balanceDueBy + '; we send the payment link once the booking is confirmed.'] : []),
    ...(record.nonRefundable ? ['These festive dates are non-refundable at the property once confirmed.'] : []),
    'If the room cannot be confirmed, the full amount goes straight back to the way you paid.',
    '', 'Questions: reply to this email or write to support@roamwise.co.in.', '— RoamWise',
  ].join('\n') });
  await putOrder(env, record);
  return record;
}

/* Full amount back to the guest's wallet. origins keep the money tied to the Cashfree payments it came from. */
export async function refundStayToWallet(env, record, reason, nowMs = Date.now(), deps = {}) {
  if (record.status === 'refunded_to_wallet') return { ok: true, duplicate: true };
  try { await onStayRefunded(env, record, nowMs, deps); } catch (_) { /* founder alert is best-effort */ }
  /* Group stays (handlers/group-pot.js): each member gets their own share back in their own wallet. */
  if (Array.isArray(record.groupMembers) && record.groupMembers.length) return refundGroupStay(env, record, reason, nowMs, deps);
  /* Wallet or coin parts go back to their lots; the card/UPI part goes back to this order's payment. */
  const fromLots = Array.isArray(record.paidFromLots) ? record.paidFromLots.reduce((t, l) => t + (Number(l.amount) || 0), 0) : 0;
  const cash = record.paidWith === 'wallet' ? 0 : Number.isFinite(record.cashAmount) ? record.cashAmount : Math.max(0, Number(record.amount || 0) - fromLots);
  const origins = [
    ...(Array.isArray(record.paidFromLots) ? record.paidFromLots.map((l) => ({ orderId: l.orderId, amount: l.amount, method: l.method, source: l.source, expiresAt: l.expiresAt, paidLot: l.paidLot, paidAt: l.paidAt })) : []),
    ...(cash > 0 ? [{ orderId: record.id, amount: cash }] : []),
  ];
  const r = await creditWallet(env, { email: record.email, phone: record.phone, refId: record.id, origins,
    note: 'Refund: ' + record.property + ' ' + record.checkin }, nowMs);
  record.status = 'refunded_to_wallet'; record.refundedAt = new Date(nowMs).toISOString(); record.refundReason = reason;
  await putOrder(env, record);
  try { await releaseHold(env, record, reason, { sendMail: deps.sendMail || sendMail, fetchImpl: deps.fetchImpl }); } catch (_) { /* fair-dealing watch is best-effort */ }
  await env.RW_KV.delete('staydue:' + record.id);
  const send = deps.sendMail || sendMail;
  const wl = await walletLinkFor(env, record.email, nowMs);
  await send(env, { to: record.email, subject: 'Refund on its way: ' + rs(record.amount), text: [
    'We could not confirm ' + record.property + ' for ' + record.checkin + '. Sorry about that.',
    rs(record.amount) + ' '+'is on its way back to the way you paid. Card and UPI refunds usually show within 5 to 7 working days. Anything you paid with RoamWise credit is back in your wallet.', '',
    'Book another stay any time: ' + SITE + '/packages/amor-checkout.html',
    wl ? 'Your wallet: ' + wl.url : '', '', '— RoamWise',
  ].filter((x) => x !== null).join('\n') });
  return { ok: true, releaseAt: r.releaseAt };
}

async function refundGroupStay(env, record, reason, nowMs, deps) {
  const send = deps.sendMail || sendMail;
  let releaseAt = '';
  for (const m of record.groupMembers) {
    const r = await creditWallet(env, { email: m.email, phone: m.phone, refId: m.orderId, origins: [{ orderId: m.orderId, amount: m.amount }],
      note: 'Refund: group stay ' + record.property + ' ' + record.checkin }, nowMs);
    releaseAt = r.releaseAt || releaseAt;
    await send(env, { to: m.email, subject: 'Refund on its way: ' + rs(m.amount), text: [
      'Hi ' + (m.first || 'there') + ', we could not confirm ' + record.property + ' for ' + record.checkin + '. Sorry about that.',
      'Your share of ' + rs(m.amount) + ' '+'is on its way back to the way you paid. Card and UPI refunds usually show within 5 to 7 working days. Anything you paid with RoamWise credit is back in your wallet.',
      '', '— RoamWise',
    ].join('\n') });
  }
  record.status = 'refunded_to_wallet'; record.refundedAt = new Date(nowMs).toISOString(); record.refundReason = reason;
  await putOrder(env, record);
  await env.RW_KV.delete('staydue:' + record.id);
  return { ok: true, releaseAt, members: record.groupMembers.length };
}

export async function confirmStay(env, record, by, nowMs, deps = {}) {
  if (!['paid_pending_confirmation', 'rescue_offered'].includes(record.status)) return false;
  record.status = 'confirmed'; record.confirmedAt = new Date(nowMs).toISOString(); record.confirmedBy = by;
  await putOrder(env, record);
  try { await setHold(env, String(record.stay || ''), record.id, { status: 'confirmed' }); } catch (_) { /* stays without calendars have no hold */ }
  if (record.checkinCode) { try { const cal = await env.RW_KV.get('cal:' + record.stay, 'json'); if (cal && cal.hostEmail) { const l = (await env.RW_KV.get('stayhandover', 'json')) || []; l.push({ id: record.id, checkin: record.checkin, hostEmail: cal.hostEmail }); await env.RW_KV.put('stayhandover', JSON.stringify(l.slice(-500))); } } catch (_) { /* best effort */ } }
  /* The partner accepted: queue its net rate for what the guest has paid (stay-finance.js; same day by default). */
  try { await queuePayout(env, record, nowMs, deps); } catch (_) { /* founder sees it in /admin/payouts */ }
  await env.RW_KV.delete('staydue:' + record.id);
  const invite = await inviteLineFor(env, record.email);
  await (deps.sendMail || sendMail)(env, { to: record.email, subject: 'Confirmed: ' + record.property, text: [
    'Your stay at ' + record.property + ' is confirmed: ' + record.checkin + ' to ' + record.checkout + '.',
    'Reference: ' + record.id + (record.kind === 'advance' ? '. Your ' + rs(record.amount) + ' advance is adjusted in the final bill.' : '.'),
    ...(record.balance > 0 ? ['Balance ' + rs(record.balance) + ' is due by ' + record.balanceDueBy + '. Pay it here (use the email you booked with): ' + SITE + '/packages/amor-checkout.html?balance=' + record.id] : []),
    ...(record.checkinCode ? ['', 'Your check-in code: ' + record.checkinCode + '. Give it to the host when you arrive; it confirms your stay with RoamWise.',
      'Please keep all payments and changes on RoamWise. If anyone offers you a cheaper "direct" deal or asks you to cancel, tell us at support@roamwise.co.in and we will add ₹500 RoamWise Coins to your wallet as thanks.'] : []),
    ...(invite ? ['', invite] : []),
    '', 'Have a lovely trip! — RoamWise',
  ].join('\n') });
  return true;
}

const page = (title, msg) => new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + title
  + '</title><body style="font:17px system-ui;background:#100c1c;color:#fff0dc;padding:28px;max-width:560px;margin:auto"><h1 style="color:#f8c985">' + title + '</h1><p>' + msg + '</p><p><a style="color:#ffd08a" href="' + SITE + '">RoamWise</a></p>',
{ status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });

/* GET /stays/decide?o=&a=&t= (signed link from the paid-booking email). */
export async function handleStayDecide(request, env, nowMs = Date.now(), deps = {}) {
  const u = new URL(request.url), id = u.searchParams.get('o') || '', a = u.searchParams.get('a') || '', t = u.searchParams.get('t') || '';
  if (!ORDER_RE.test(id) || !ACTIONS[a] || !env.RW_KV || !(await verifyLink(env.WALLET_LINK_SECRET, 'decide', id + ':' + a, t, nowMs))) return page('Link not valid', 'This link has expired or is not valid. Write to support@roamwise.co.in.');
  const record = await getOrder(env, id);
  if (!record) return page('Booking not found', 'We could not find this booking.');
  if (record.status === 'confirmed') return page('Already confirmed', record.property + ' is confirmed for ' + record.checkin + '.');
  if (record.status === 'refunded_to_wallet') return page('Already refunded', 'This booking was refunded to the guest wallet.');
  if (record.status === 'rescue_offered' && (a === 'confirm' || a === 'fconfirm')) { await confirmStay(env, record, a === 'confirm' ? 'host_late' : 'founder', nowMs, deps); return page('Confirmed. Thank you!', record.property + ', ' + record.checkin + '. The guest has been told (they had been offered other stays; this confirmation wins).'); }
  if (record.status !== 'paid_pending_confirmation') return page('Not paid yet', 'This booking has no verified payment.');
  if (a === 'confirm' || a === 'fconfirm') { await confirmStay(env, record, a === 'confirm' ? 'host' : 'founder', nowMs, deps); return page('Confirmed. Thank you!', record.property + ', ' + record.checkin + ' to ' + record.checkout + '. The guest has been told.'); }
  if (a === 'extend') {
    if (record.fastConfirm) return page('Please confirm or decline now', 'Bookings from connected calendars must be answered within ' + CONFIRM_MINUTES + ' minutes (MOU Annexure B2). Use the Confirm or Can\'t host link.');
    if (record.extended) return page('Already extended', 'More time was already given. Please confirm or decline before ' + record.decisionDue + '.');
    record.extended = true;
    record.decisionDue = new Date(Math.min(Date.parse(record.paidAt) + DECIDE_MAX_MS, nowMs + 48 * 3600 * 1000)).toISOString();
    await putOrder(env, record); await env.RW_KV.put('staydue:' + id, record.decisionDue, TTL);
    return page('More time given', 'Please confirm or decline before ' + record.decisionDue.replace('T', ' ').slice(0, 16) + ' UTC.');
  }
  await refundStayToWallet(env, record, a === 'decline' ? 'host_declined' : 'founder_refund', nowMs, deps);
  return page('Refunded', 'The guest has the full amount in their RoamWise wallet and has been told.');
}

/* Hourly: decisions past their deadline go to the guest wallet. */
export async function runStayDeadlines(env, nowMs = Date.now(), deps = {}) {
  if (!env.RW_KV) return { checked: 0, refunded: 0 };
  let cursor, checked = 0, refunded = 0;
  do {
    const page = await env.RW_KV.list({ prefix: 'staydue:', cursor });
    for (const k of page.keys) {
      checked++;
      const id = k.name.slice(8), record = await getOrder(env, id);
      if (record && record.status === 'rescue_offered') { if (Date.parse(record.rescueDue) <= nowMs) { await refundStayToWallet(env, record, 'no_answer', nowMs, deps); refunded++; } continue; }
      if (!record || record.status !== 'paid_pending_confirmation') { await env.RW_KV.delete(k.name); continue; }
      if (Date.parse(record.decisionDue) <= nowMs) { if (record.fastConfirm) await offerRescue(env, record, nowMs, deps); else { await refundStayToWallet(env, record, 'no_answer', nowMs, deps); refunded++; } }
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return { checked, refunded };
}


/* The host's own notice. No guest phone or email here: those go out 48 h before check-in (MOU Annexure B5). */
async function hostNotice(env, cal, record, L, deps = {}) {
  if (!cal) return;
  /* Real-time push to the host's own RoamWise app (category 'partner'; no guest contact details in it). */
  if (cal.uid) await (deps.push || pushToUid)(env, cal.uid, { category: 'partner', tag: 'stay-' + record.id.slice(-8),
    title: L ? 'Confirm in ' + CONFIRM_MINUTES + ' min: new booking' : 'New booking confirmed',
    body: record.property + ' · ' + record.checkin + ' to ' + record.checkout + ' · ' + (record.guests || 2) + ' guests' + (L ? '. Open the email or partner studio to confirm.' : '. Dates are blocked for you.'),
    url: '/partner/' }).catch(() => null);
  if (!cal.hostEmail) return;
  const send = deps.sendMail || sendMail;
  await send(env, { to: cal.hostEmail, subject: (L ? 'Confirm in ' + CONFIRM_MINUTES + ' minutes: ' : 'New booking confirmed: ') + record.checkin + ' to ' + record.checkout, text: [
    'Namaste,', '',
    'A guest has paid RoamWise for ' + record.property + ': ' + record.checkin + ' to ' + record.checkout + ' (' + record.nights + ' night' + (record.nights > 1 ? 's' : '') + ', ' + (record.guests || 2) + ' guests).',
    'Reference: ' + record.id.slice(-8).toUpperCase() + '.',
    ...(L ? ['', 'Please answer within ' + CONFIRM_MINUTES + ' minutes:', 'Confirm (the room is free): ' + L.confirm, "Can't host: " + L.decline, '', 'No answer in ' + CONFIRM_MINUTES + ' minutes refunds the guest automatically.']
      : ['', 'It was confirmed automatically because your calendars showed the room free. The dates are now blocked in RoamWise\'s calendar link.']),
    '', 'When the guest arrives, ask for their 6-digit check-in code and enter it here: ' + await arrivedLink(env, record.id) + ' (it records the arrival and protects you if a guest later disputes the stay).', 'Guest contact details reach you 48 hours before check-in.',
    'Your share is paid after check-in, as in your MOU.', '', 'Warm regards,', 'Mohit Pandey', 'Founder, RoamWise'].join('\n') });
}

/* The guest's status page calls this: an overdue 20-minute decision is settled at once instead of waiting for the hourly job. */
export async function settleIfOverdue(env, record, nowMs = Date.now(), deps = {}) {
  if (!record) return record;
  if (record.status === 'rescue_offered') { if (Date.parse(record.rescueDue) <= nowMs) await refundStayToWallet(env, record, 'no_answer', nowMs, deps); return record; }
  if (record.status !== 'paid_pending_confirmation' || !record.fastConfirm) return record;
  if (Date.parse(record.decisionDue) > nowMs) return record;
  /* Not a refund yet: the guest is offered nearby stays first (stay-rescue.js). */
  await offerRescue(env, record, nowMs, deps);
  return record;
}

/* Hourly: guest contact details to the host 48 h before check-in, once (MOU Annexure B5). */
export async function runStayHandovers(env, nowMs = Date.now(), deps = {}) {
  if (!env.RW_KV) return { sent: 0 };
  const list = (await env.RW_KV.get('stayhandover', 'json')) || [], keep = [];
  let sent = 0;
  for (const h of list) {
    const due = Date.parse(h.checkin + 'T00:00:00Z') - 48 * 3600000;
    if (nowMs < due) { keep.push(h); continue; }
    const r = await getOrder(env, h.id);
    if (r && r.status === 'confirmed' && h.hostEmail) {
      try { await (deps.sendMail || sendMail)(env, { to: h.hostEmail, subject: 'Guest arriving ' + r.checkin + ': ' + r.property, text: ['Namaste,', '', 'Your RoamWise guest arrives on ' + r.checkin + ' (reference ' + r.id.slice(-8).toUpperCase() + ').', 'Phone: ' + r.phone, 'Email: ' + r.email, '', 'Use these details only for this stay (MOU clause 14 and Annexure B). Ask the guest for their check-in code when they arrive.', '', 'Warm regards,', 'Mohit Pandey', 'Founder, RoamWise'].join('\n') }); sent++; } catch (_) { keep.push(h); }
    }
  }
  await env.RW_KV.put('stayhandover', JSON.stringify(keep.slice(-500)));
  return { sent };
}

async function arrivedLink(env, id) {
  if (!env.WALLET_LINK_SECRET) return SITE + '/help/';
  const t = await signLink(env.WALLET_LINK_SECRET, 'decide', id + ':' + ARRIVED, Date.now() + 120 * 24 * 3600 * 1000);
  return API + '/stays/arrived?o=' + id + '&t=' + t;
}

/* GET /stays/arrived?o=&t=[&code=] — the host records the guest's arrival with the guest's check-in code. */
export async function handleStayArrived(request, env, nowMs = Date.now()) {
  const u = new URL(request.url), id = u.searchParams.get('o') || '', t = u.searchParams.get('t') || '', code = (u.searchParams.get('code') || '').replace(/\D/g, '');
  if (!ORDER_RE.test(id) || !env.RW_KV || !(await verifyLink(env.WALLET_LINK_SECRET, 'decide', id + ':' + ARRIVED, t, nowMs))) return page('Link not valid', 'This link has expired or is not valid. Write to support@roamwise.co.in.');
  const record = await getOrder(env, id);
  if (!record || record.status !== 'confirmed' || !record.checkinCode) return page('Booking not found', 'This booking is not a confirmed RoamWise stay.');
  if (record.checkedInAt) return page('Arrival recorded', 'The guest arrived on ' + record.checkedInAt.slice(0, 10) + '. Thank you!');
  if (!code) return new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Guest arrived</title><body style="font:17px system-ui;background:#100c1c;color:#fff0dc;padding:28px;max-width:560px;margin:auto"><h1 style="color:#f8c985">Guest arrived?</h1><p>' + record.property + ', ' + record.checkin + '. Enter the 6-digit code the guest shows you.</p><form method="get"><input type="hidden" name="o" value="' + id + '"><input type="hidden" name="t" value="' + t.replace(/"/g, '') + '"><input name="code" inputmode="numeric" maxlength="6" autofocus style="font:24px system-ui;padding:10px;border-radius:10px;width:9em"> <button style="font:18px system-ui;padding:10px 16px;border-radius:10px;background:#f8c985;border:0">Record arrival</button></form>', { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
  const tries = (record.arrivalTries || 0) + 1;
  if (tries > 5) return page('Too many tries', 'Please write to support@roamwise.co.in to record this arrival.');
  if (code !== record.checkinCode) { record.arrivalTries = tries; await putOrder(env, record); return page('Code does not match', 'Please check the code with the guest and try again (' + (5 - tries) + ' tries left).'); }
  record.checkedInAt = new Date(nowMs).toISOString(); await putOrder(env, record);
  return page('Arrival recorded. Thank you!', 'Have a lovely stay with your guest. Your share is paid as in your MOU.');
}

/* For stay-rescue.js: the new host hears about a moved booking the same way as an instant one. */
export async function hostNoticePublic(env, cal, record, deps = {}) { return hostNotice(env, cal, record, null, deps); }
