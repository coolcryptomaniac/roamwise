/* ============================================================================
   worker/handlers/stay-rescue.js — fewer refunds: reminders, a call, then a better stay instead of money back
   ============================================================================
   Why: Airbnb and Agoda give "request to book" hosts 24 hours; RoamWise promises 20 minutes, so a missed answer
   must not mean a lost trip. Booking.com's rule when a property cannot honour a booking is to move the guest to an
   equal-or-better stay at no extra cost; we do the same, automatically, within a price band.

   Timeline for a paid booking that calendars could not confirm (T = payment):
     T+0   host: email + WhatsApp (utility template) with one-tap Confirm / Can't host
     T+5   host: reminder (email + WhatsApp)
     T+10  founder/ops: "call the host now" with a tel: link and a confirm-on-their-behalf link
     T+20  guest: rescue offer. Up to 3 nearby stays that are confirmable right now (calendars free, instant):
             cheaper or same → switch free, the difference back to the wallet
             up to 10% dearer → RoamWise pays the difference (convenience discount)
             more than 10% dearer → the guest pays only what is above that 10%
           plus "keep waiting for the host" (only if check-in is more than a day away) and "refund now".
           The host's Confirm link keeps working until the guest chooses.
     T+2h  (or 12 h before check-in, whichever is sooner) nothing chosen and no host → full refund, as before.
   Driven by a 5-minute cron (worker.js) reading ONE KV index (stayesc), plus the guest's status page.
   Storage: stayesc (index) · stayindex (bookable stays with town, coordinates, nightly price).
   ========================================================================= */
import { sendMail } from '../lib/mailer.js';
import { signLink, verifyLink } from '../lib/wallet-core.js';
import { creditWallet } from './wallet.js';
import { checkAvailability, addHold, releaseHold, loadCal } from './stay-availability.js';
import { sendWhatsAppTemplate } from '../lib/whatsapp.js';
import { recordStayInvoice } from './stay-finance.js';

const API = 'https://roamwise-api.founder-f53.workers.dev';
const FOUNDER = 'founder@roamwise.co.in';
const MIN = 60000;
export const STEPS = [{ at: 5, step: 'remind' }, { at: 10, step: 'call' }, { at: 20, step: 'rescue' }];
export const BAND = 0.10;              // RoamWise covers up to 10% more for a like-for-like stay
const MAX_OPTIONS = 3;
const rs = (n) => '₹' + Math.round(Number(n || 0)).toLocaleString('en-IN');
const getOrder = (env, id) => env.RW_KV.get('stayorder:' + id, 'json');
const putOrder = (env, r) => env.RW_KV.put('stayorder:' + r.id, JSON.stringify(r), { expirationTtl: 60 * 60 * 24 * 180 });

/* ---------- stay index: what can be offered as an alternative ---------- */
export async function indexStay(env, entry) {
  if (!env.RW_KV || !entry || !entry.stay) return;
  const list = ((await env.RW_KV.get('stayindex', 'json')) || []).filter((x) => x.stay !== entry.stay);
  list.push({ stay: entry.stay, property: String(entry.property || entry.stay).slice(0, 110), town: String(entry.town || '').slice(0, 60), lat: Number(entry.lat) || null, lng: Number(entry.lng) || null, nightly: Math.round(Number(entry.nightly) || 0), rooms: Math.max(1, Number(entry.rooms) || 1), commissionPct: Number(entry.commissionPct) === 5 ? 5 : 7, updatedAt: new Date().toISOString() });
  await env.RW_KV.put('stayindex', JSON.stringify(list.slice(-2000)));
}
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z]/g, '');
export function km(a, b) {
  if (!a.lat || !b.lat) return null;
  const R = 6371, r = (d) => d * Math.PI / 180, dLa = r(b.lat - a.lat), dLo = r(b.lng - a.lng);
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
/* Price band for one option against what the guest paid for the whole stay. */
export function band(paid, total) {
  const diff = total - paid;
  if (diff <= 0) return { kind: 'cheaper', guestPays: 0, roamwiseCovers: 0, refundToWallet: -diff };
  const cover = Math.min(diff, Math.round(paid * BAND));
  return { kind: diff === cover ? 'covered' : 'topup', guestPays: diff - cover, roamwiseCovers: cover, refundToWallet: 0 };
}

export async function findAlternates(env, record, opts = {}) {
  const paid = Number(record.total) || 0;
  if (!(paid > 0) || !record.checkin) return [];
  const list = (await env.RW_KV.get('stayindex', 'json')) || [];
  const here = list.find((x) => x.stay === record.stay) || { town: record.town || '', lat: null, lng: null };
  const nights = Number(record.nights) || 1, rooms = Number(record.rooms) || 1;
  const near = list.filter((x) => x.stay !== record.stay && x.nightly > 0 && x.rooms >= rooms).map((x) => {
    const d = km(here, x), sameTown = norm(x.town) && norm(x.town) === norm(here.town);
    return { ...x, km: d, sameTown, total: x.nightly * nights * rooms };
  }).filter((x) => (x.km != null ? x.km <= 30 : x.sameTown) && x.total <= paid * 1.5)
    .sort((a, b) => (a.km ?? (a.sameTown ? 0 : 99)) - (b.km ?? (b.sameTown ? 0 : 99)) || Math.abs(a.total - paid) - Math.abs(b.total - paid)).slice(0, 8);
  const out = [];
  for (const x of near) {
    const cal = await loadCal(env, x.stay);
    if (!cal || cal.mode !== 'instant') continue;                       // only stays that confirm themselves
    if (x.stay.startsWith('p_')) {                                      // self-onboarded: only once approved and bookable
      if (env.PARTNER_DIRECT_BOOKING !== 'true') continue;
      const rate = await env.RW_KV.get('stayrate:' + x.stay, 'json'); if (!rate || rate.kind !== 'nightly') continue;
    }
    const a = await checkAvailability(env, x.stay, record.checkin, record.checkout, { fetchImpl: opts.fetchImpl });
    if (a.state !== 'free' || a.free < rooms) continue;
    out.push({ stay: x.stay, property: x.property, town: x.town, km: x.km != null ? Math.round(x.km * 10) / 10 : null, total: x.total, ...band(paid, x.total) });
    if (out.length >= MAX_OPTIONS) break;
  }
  /* Cheaper and covered options first, then the smallest top-up. */
  return out.sort((a, b) => a.guestPays - b.guestPays || (a.km ?? 0) - (b.km ?? 0));
}

/* ---------- escalation index ---------- */
export async function scheduleEscalation(env, record, nowMs = Date.now()) {
  const list = ((await env.RW_KV.get('stayesc', 'json')) || []).filter((x) => x.id !== record.id);
  list.push({ id: record.id, paidAt: nowMs, done: [] });
  await env.RW_KV.put('stayesc', JSON.stringify(list.slice(-500)));
}
async function rescueLink(env, id, action, alt, nowMs) {
  const t = await signLink(env.WALLET_LINK_SECRET, 'rescue', id + ':' + action + ':' + (alt || ''), nowMs + 3 * 86400000);
  return API + '/stays/rescue?o=' + id + '&a=' + action + (alt ? '&alt=' + alt : '') + '&t=' + t;
}

export async function runStayEscalations(env, nowMs = Date.now(), deps = {}) {
  if (!env.RW_KV) return { ran: 0 };
  const send = deps.sendMail || sendMail, wa = deps.whatsapp || sendWhatsAppTemplate;
  const list = (await env.RW_KV.get('stayesc', 'json')) || [], keep = [];
  let ran = 0;
  for (const e of list) {
    const r = await getOrder(env, e.id);
    if (!r || !['paid_pending_confirmation', 'rescue_offered'].includes(r.status)) continue;      // decided: drop
    const mins = (nowMs - e.paidAt) / MIN;
    try {
      for (const s of STEPS) {
        if (mins < s.at || e.done.includes(s.step)) continue;
        e.done.push(s.step); ran++;
        const cal = await loadCal(env, r.stay);
        if (s.step === 'remind' && cal) {
          if (cal.hostEmail) await send(env, { to: cal.hostEmail, subject: 'Reminder: please confirm ' + r.checkin + ' (15 minutes left)', text: 'A paid RoamWise guest is waiting for ' + r.property + ', ' + r.checkin + ' to ' + r.checkout + '.\n\nConfirm: ' + (r.hostLinks || {}).confirm + "\nCan't host: " + (r.hostLinks || {}).decline + '\n\n— RoamWise' });
          if (cal.hostPhone) await wa(env, cal.hostPhone, 'host_confirm_reminder', [r.property, r.checkin, '15'], (r.hostLinks || {}).confirm);
        }
        if (s.step === 'call') {
          const phone = (cal && cal.hostPhone) || '';
          await send(env, { to: FOUNDER, subject: 'Call now: ' + r.property + ' has not confirmed (10 min)', text: ['Booking ' + r.id.slice(-8).toUpperCase() + ' · ' + r.checkin + ' to ' + r.checkout + ' · ' + rs(r.amount), phone ? 'Call the host: tel:' + phone.replace(/[^\d+]/g, '') : 'No host phone on file.', 'If the host says yes on the call, confirm for them: ' + (r.founderLinks || {}).fconfirm, 'In 10 minutes the guest is offered nearby stays automatically.'].join('\n') });
          if (env.FOUNDER_WHATSAPP) await wa(env, env.FOUNDER_WHATSAPP, 'ops_call_host', [r.property, r.checkin, phone || 'no phone'], (r.founderLinks || {}).fconfirm);
        }
        if (s.step === 'rescue') await offerRescue(env, r, nowMs, deps);
      }
      const fresh = await getOrder(env, e.id);
      if (fresh && fresh.status === 'rescue_offered' && Date.parse(fresh.rescueDue) <= nowMs) { await (deps.refund || defaultRefund)(env, fresh, 'no_answer', nowMs, deps); continue; }
    } catch (_) { /* retried on the next run */ }
    keep.push(e);
  }
  await env.RW_KV.put('stayesc', JSON.stringify(keep));
  return { ran };
}
async function defaultRefund(env, record, reason, nowMs, deps) { const { refundStayToWallet } = await import('./stay-lifecycle.js'); return refundStayToWallet(env, record, reason, nowMs, deps); }

export async function offerRescue(env, r, nowMs = Date.now(), deps = {}) {
  if (r.status !== 'paid_pending_confirmation') return r;
  const send = deps.sendMail || sendMail;
  const options = await findAlternates(env, r, deps).catch(() => []);
  const checkinMs = Date.parse(r.checkin + 'T06:30:00Z');                          // noon IST on check-in day
  const due = Math.min(nowMs + 2 * 3600000, checkinMs - 12 * 3600000);
  r.status = 'rescue_offered'; r.rescueOptions = options; r.rescueAt = new Date(nowMs).toISOString();
  r.rescueDue = new Date(Math.max(due, nowMs + 30 * MIN)).toISOString();
  await putOrder(env, r);
  const lines = [];
  for (const [i, o] of options.entries()) {
    const why = o.kind === 'cheaper' ? (o.refundToWallet ? 'costs less: ' + rs(o.refundToWallet) + ' comes back to your RoamWise wallet' : 'same price, nothing to pay')
      : o.kind === 'covered' ? 'costs ' + rs(o.roamwiseCovers) + ' more and RoamWise pays that for you'
      : 'RoamWise pays ' + rs(o.roamwiseCovers) + ' and you pay ' + rs(o.guestPays);
    lines.push((i + 1) + '. ' + o.property + (o.km != null ? ' (' + o.km + ' km away)' : o.town ? ', ' + o.town : '') + ': ' + why + '.\n   Switch: ' + await rescueLink(env, r.id, 'switch', o.stay, nowMs));
  }
  const canWait = checkinMs - nowMs > 24 * 3600000;
  await send(env, { to: r.email, subject: (options.length ? 'Your stay: nearby rooms ready for you' : 'Your stay: still waiting for the property'), text: [
    'Namaste,', '', r.property + ' has not confirmed your ' + r.checkin + ' booking yet. We do not want your trip to wait.',
    ...(options.length ? ['', 'These nearby stays are free on your dates and confirm instantly:', ...lines] : ['', 'We could not find another stay nearby that is free on your dates right now.']),
    ...(canWait ? ['', 'Prefer to keep waiting for ' + r.property + '? ' + await rescueLink(env, r.id, 'wait', '', nowMs)] : []),
    '', 'Rather have your money back? ' + await rescueLink(env, r.id, 'refund', '', nowMs),
    '', 'If you do nothing, we refund you in full on ' + r.rescueDue.replace('T', ' ').slice(0, 16) + ' UTC, unless the property confirms first.',
    '', 'Warm regards,', 'Mohit Pandey', 'Founder, RoamWise'].join('\n') });
  if (r.phone && options.length) await (deps.whatsapp || sendWhatsAppTemplate)(env, r.phone, 'guest_stay_options', [r.property, r.checkin, String(options.length)], await rescueLink(env, r.id, 'view', '', nowMs));
  return r;
}

/* Move a paid booking to the chosen alternative. extraPaid = what the guest paid on top (top-up order). */
export async function performSwitch(env, record, altStay, extraPaid = 0, deps = {}) {
  const opt = (record.rescueOptions || []).find((o) => o.stay === altStay);
  if (!opt) return { ok: false, why: 'That option is no longer offered.' };
  if (opt.guestPays > extraPaid) return { ok: false, why: 'top-up missing' };
  const a = await checkAvailability(env, altStay, record.checkin, record.checkout, { fetchImpl: deps.fetchImpl });
  if (a.state !== 'free') return { ok: false, why: 'That stay has just been booked. Please pick another option or take a refund.' };
  const nowMs = Date.now(), from = { stay: record.stay, property: record.property, total: record.total };
  await releaseHold(env, record, 'no_answer', { sendMail: deps.sendMail || sendMail, fetchImpl: deps.fetchImpl });
  const cal = await loadCal(env, altStay), idx = ((await env.RW_KV.get('stayindex', 'json')) || []).find((x) => x.stay === altStay) || {};
  Object.assign(record, { movedFrom: from, stay: altStay, property: opt.property, supplier: altStay, total: opt.total, convenienceDiscount: opt.roamwiseCovers, extraPaid,
    supplierNet: [{ label: 'Partner share (moved booking)', cost: Math.round(opt.total * (100 - (Number(idx.commissionPct) || 7))) / 100 }], status: 'paid_pending_confirmation', fastConfirm: false });
  await addHold(env, altStay, { id: record.id, checkin: record.checkin, checkout: record.checkout, units: Number(record.rooms) || 1, status: 'held', calendarSaid: 'free' });
  if (opt.refundToWallet > 0) await creditWallet(env, { email: record.email, phone: record.phone, refId: record.id + ':moved', origins: [{ orderId: record.id, amount: opt.refundToWallet }], note: 'Difference after moving to ' + opt.property }, nowMs);
  await putOrder(env, record);
  if (extraPaid > 0) { try { await recordStayInvoice(env, record, 'balance', extraPaid, nowMs, deps); } catch (_) { /* queued inside */ } }
  const { confirmStay } = await import('./stay-lifecycle.js');
  await confirmStay(env, record, 'rescue', nowMs, deps);
  await (deps.sendMail || sendMail)(env, { to: FOUNDER, subject: 'Booking moved: ' + from.property + ' → ' + opt.property, text: record.id + ' · ' + record.checkin + ' · paid ' + rs(from.total) + ', new ' + rs(opt.total) + ', RoamWise covered ' + rs(opt.roamwiseCovers) + ', guest topped up ' + rs(extraPaid) + (opt.refundToWallet ? ', ' + rs(opt.refundToWallet) + ' back to wallet' : '') + '.' });
  if (cal && cal.hostEmail) { const { hostNoticePublic } = await import('./stay-lifecycle.js'); await hostNoticePublic(env, cal, record, deps); }
  return { ok: true, record };
}

const page = (title, msg, extra = '') => new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + title + '</title><body style="font:17px system-ui;background:#080B18;color:#F2EEF7;padding:28px;max-width:600px;margin:auto"><h1 style="color:#E8BA6C">' + title + '</h1><p>' + msg + '</p>' + extra, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
const escH = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* GET /stays/rescue?o=&a=switch|wait|refund|view[&alt=]&t= — the guest's one-tap choice. */
export async function handleStayRescue(request, env, deps = {}) {
  const u = new URL(request.url), id = u.searchParams.get('o') || '', a = u.searchParams.get('a') || '', alt = u.searchParams.get('alt') || '', t = u.searchParams.get('t') || '';
  if (!/^rwstay_[a-f0-9]{32}$/.test(id) || !['switch', 'wait', 'refund', 'view'].includes(a) || !env.RW_KV || !(await verifyLink(env.WALLET_LINK_SECRET, 'rescue', id + ':' + a + ':' + alt, t, Date.now()))) return page('Link not valid', 'This link has expired. Write to support@roamwise.co.in and we will sort it out.');
  const r = await getOrder(env, id);
  if (!r) return page('Booking not found', 'We could not find this booking.');
  if (r.status === 'confirmed') return page('You are confirmed', escH(r.property) + ', ' + r.checkin + ' to ' + r.checkout + '. Have a lovely trip!');
  if (r.status === 'refunded_to_wallet') return page('Already refunded', 'Your money is on its way back.');
  if (r.status !== 'rescue_offered') return page('Still with the property', 'We are waiting for the property to confirm. You will hear from us soon.');
  if (a === 'view') {
    const rows = [];
    for (const o of r.rescueOptions || []) rows.push('<li style="margin:10px 0"><b>' + escH(o.property) + '</b>' + (o.km != null ? ' · ' + o.km + ' km' : '') + '<br>' + (o.guestPays ? 'You pay ' + rs(o.guestPays) + ' (RoamWise covers ' + rs(o.roamwiseCovers) + ')' : o.refundToWallet ? rs(o.refundToWallet) + ' back to your wallet' : o.roamwiseCovers ? 'RoamWise covers the ' + rs(o.roamwiseCovers) + ' difference' : 'Same price') + '<br><a style="color:#E8BA6C" href="' + await rescueLink(env, id, 'switch', o.stay, Date.now()) + '">Switch to this stay →</a></li>');
    return page('Your options', 'Pick one, or take a <a style="color:#E8BA6C" href="' + await rescueLink(env, id, 'refund', '', Date.now()) + '">full refund</a>.', '<ol>' + rows.join('') + '</ol>');
  }
  if (a === 'refund') { await defaultRefund(env, r, 'guest_chose_refund', Date.now(), deps); return page('Refund started', 'The full amount is on its way back. Sorry this one did not work out.'); }
  if (a === 'wait') {
    const checkinMs = Date.parse(r.checkin + 'T06:30:00Z');
    if (checkinMs - Date.now() < 24 * 3600000) return page('Too close to check-in', 'Your check-in is less than a day away, so we cannot wait longer. Please pick an option or take a refund.');
    r.rescueDue = new Date(Math.min(Date.now() + 6 * 3600000, checkinMs - 12 * 3600000)).toISOString(); r.guestWaiting = true; await putOrder(env, r);
    return page('We will keep waiting', 'We keep asking ' + escH(r.property) + ' until ' + r.rescueDue.replace('T', ' ').slice(0, 16) + ' UTC. If they do not confirm, you get a full refund automatically.');
  }
  const opt = (r.rescueOptions || []).find((o) => o.stay === alt);
  if (!opt) return page('Option not available', 'Please pick another option or take a refund.');
  if (opt.guestPays > 0) {
    const { createTopUp } = await import('./direct-pay.js');
    const j = await createTopUp(env, r, opt);
    if (!j.payment_session_id) return page('Payment could not start', 'Nothing was charged. Please try again in a minute.');
    return page('Pay ' + rs(opt.guestPays) + ' to switch', 'RoamWise covers ' + rs(opt.roamwiseCovers) + ' of the difference for you. Opening secure payment…', '<script src="https://sdk.cashfree.com/js/v3/cashfree.js"></script><script>Cashfree({mode:' + JSON.stringify(j.environment) + '}).checkout({paymentSessionId:' + JSON.stringify(j.payment_session_id) + ',redirectTarget:"_self"})</script>');
  }
  const s = await performSwitch(env, r, alt, 0, deps);
  return s.ok ? page('Switched and confirmed', 'You are booked at ' + escH(opt.property) + ', ' + r.checkin + ' to ' + r.checkout + '. Details are in your email.') : page('Could not switch', escH(s.why));
}
